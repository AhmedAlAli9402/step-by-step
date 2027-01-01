package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/ahmed.alali/step-by-step/backend/internal/database"
)

func newTestApp(store todoStore) http.Handler {
	a := &app{store: store}
	mux := http.NewServeMux()
	mux.HandleFunc("/todos", a.todoCollectionHandler)
	mux.HandleFunc("/todos/", a.todoItemHandler)
	mux.HandleFunc("/stats", a.statsHandler)
	return mux
}

// forEachStore runs a test against the in-memory store and, when TEST_DATABASE_URL points at an
// empty Postgres database, against the SQL store too.
func forEachStore(t *testing.T, fn func(t *testing.T, h http.Handler)) {
	t.Run("memory", func(t *testing.T) { fn(t, newTestApp(newMemoryStore())) })
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		return
	}
	t.Run("postgres", func(t *testing.T) {
		db, err := sql.Open("postgres", url)
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		if _, err := db.Exec(`DROP TABLE IF EXISTS user_daily_results, daily_results, todos, users CASCADE`); err != nil {
			t.Fatal(err)
		}
		if err := database.EnsureSchema(db); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(`INSERT INTO users (id, username, password_hash) VALUES (7, 'tester', 'x')`); err != nil {
			t.Fatal(err)
		}
		fn(t, newTestApp(newSQLStore(db)))
	})
}

func call(t *testing.T, h http.Handler, method, path string, body any, out any) int {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("X-User-ID", "7")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatalf("%s %s: decode %q: %v", method, path, rec.Body.String(), err)
		}
	}
	return rec.Code
}

type statsBody struct {
	DailyResults  map[string]DailyResult `json:"dailyResults"`
	PeriodResults []PeriodResult         `json:"periodResults"`
	OverallScore  float64                `json:"overallScore"`
}

func TestMonthTaskIsNormalisedToFirstOfMonthAndKeptOutOfDays(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		var created Todo
		code := call(t, h, "POST", "/todos", map[string]any{"title": "Read 4 books", "dueDate": "2025-11-17", "score": 8, "scoreMax": 10, "period": "month"}, &created)
		if code != http.StatusCreated {
			t.Fatalf("create: %d", code)
		}
		if created.Period != "month" || created.DueDate != "2025-11-01" {
			t.Fatalf("got period %q due %q, want month 2025-11-01", created.Period, created.DueDate)
		}

		var day []Todo
		call(t, h, "GET", "/todos?date=2025-11-01", nil, &day)
		if len(day) != 0 {
			t.Fatalf("day list on the 1st should not include month tasks, got %d", len(day))
		}
		var month []Todo
		call(t, h, "GET", "/todos?date=2025-11-01&period=month", nil, &month)
		if len(month) != 1 {
			t.Fatalf("month list: got %d, want 1", len(month))
		}

		var stats statsBody
		call(t, h, "GET", "/stats", nil, &stats)
		if len(stats.DailyResults) != 0 {
			t.Fatalf("month task must not create a daily result, got %v", stats.DailyResults)
		}
	})
}

func TestYearTaskIsNormalisedToFirstOfJanuary(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		var created Todo
		call(t, h, "POST", "/todos", map[string]any{"title": "Run a marathon", "dueDate": "2025-06-09", "score": 0, "scoreMax": 10, "period": "year"}, &created)
		if created.Period != "year" || created.DueDate != "2025-01-01" {
			t.Fatalf("got period %q due %q, want year 2025-01-01", created.Period, created.DueDate)
		}
	})
}

func TestDayTasksDefaultToDayPeriod(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		var created Todo
		call(t, h, "POST", "/todos", map[string]any{"title": "Walk", "dueDate": "2025-11-17", "score": 1, "scoreMax": 2}, &created)
		if created.Period != "day" || created.DueDate != "2025-11-17" {
			t.Fatalf("got period %q due %q", created.Period, created.DueDate)
		}
	})
}

func TestRejectsUnknownPeriod(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		if code := call(t, h, "POST", "/todos", map[string]any{"title": "x", "scoreMax": 2, "period": "week"}, nil); code != http.StatusBadRequest {
			t.Fatalf("create with bad period: %d", code)
		}
		if code := call(t, h, "GET", "/todos?period=week", nil, nil); code != http.StatusBadRequest {
			t.Fatalf("list with bad period: %d", code)
		}
	})
}

func TestStatsSettleEndedPeriodsLikeADay(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		// November 2025: 8 + 6 of 10 + 10 = 70% -> +8%, lands on 1 Dec 2025.
		call(t, h, "POST", "/todos", map[string]any{"title": "A", "dueDate": "2025-11-03", "score": 8, "scoreMax": 10, "period": "month"}, nil)
		call(t, h, "POST", "/todos", map[string]any{"title": "B", "dueDate": "2025-11-20", "score": 6, "scoreMax": 10, "period": "month"}, nil)
		// Year 2025: 2 of 10 = 20% -> -12%, lands on 1 Jan 2026.
		call(t, h, "POST", "/todos", map[string]any{"title": "C", "dueDate": "2025-03-01", "score": 2, "scoreMax": 10, "period": "year"}, nil)
		// The current month has not ended, so it shows progress but does not move the score.
		call(t, h, "POST", "/todos", map[string]any{"title": "D", "dueDate": todayUTC().Format(dateLayout), "score": 10, "scoreMax": 10, "period": "month"}, nil)

		var stats statsBody
		call(t, h, "GET", "/stats", nil, &stats)
		byKey := map[string]PeriodResult{}
		for _, p := range stats.PeriodResults {
			byKey[p.Period+":"+p.Start] = p
		}
		nov := byKey["month:2025-11-01"]
		if !nov.Settled || nov.SettlesOn != "2025-12-01" || nov.TotalScore != 14 || nov.TotalMax != 20 {
			t.Fatalf("november: %+v", nov)
		}
		if math.Abs(nov.Delta-0.08) > 1e-9 {
			t.Fatalf("november delta %v, want 0.08", nov.Delta)
		}
		yr := byKey["year:2025-01-01"]
		if !yr.Settled || yr.SettlesOn != "2026-01-01" || math.Abs(yr.Delta-(-0.12)) > 1e-9 {
			t.Fatalf("year: %+v", yr)
		}
		now := todayUTC()
		cur := byKey["month:"+time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).Format(dateLayout)]
		if cur.Settled || cur.Percent != 1 {
			t.Fatalf("current month: %+v", cur)
		}
		want := 1.08 * 0.88
		if math.Abs(stats.OverallScore-want) > 1e-9 {
			t.Fatalf("overall %v, want %v", stats.OverallScore, want)
		}
	})
}

func TestMonthDeltaIsCappedLikeADay(t *testing.T) {
	if got := dayContribution(1); got != 0.2 {
		t.Fatalf("full month: %v", got)
	}
	if got := dayContribution(0); got != -0.2 {
		t.Fatalf("empty month: %v", got)
	}
}

func TestScoreMaxUpTo50(t *testing.T) {
	forEachStore(t, func(t *testing.T, h http.Handler) {
		var created Todo
		if code := call(t, h, "POST", "/todos", map[string]any{"title": "Pages read", "dueDate": "2025-11-17", "score": 35, "scoreMax": 50}, &created); code != http.StatusCreated {
			t.Fatalf("create with scoreMax 50: %d", code)
		}
		if created.ScoreMax != 50 || created.Score != 35 {
			t.Fatalf("got score %d/%d, want 35/50", created.Score, created.ScoreMax)
		}
		if code := call(t, h, "POST", "/todos", map[string]any{"title": "Too big", "dueDate": "2025-11-17", "scoreMax": 51}, nil); code != http.StatusBadRequest {
			t.Fatalf("create with scoreMax 51: %d", code)
		}
	})
}
