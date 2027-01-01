package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ahmed.alali/step-by-step/backend/internal/database"
	"github.com/joho/godotenv"
	_ "github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
)

const dateLayout = "2006-01-02"

var errNotFound = errors.New("todo not found")
var errUnauthorized = errors.New("unauthorized")

// Todo represents a single task inside the list.
type Todo struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Completed   bool   `json:"completed"`
	DueDate     string `json:"dueDate"`
	Score       int    `json:"score"`
	ScoreMax    int    `json:"scoreMax"`
	WeeklyGroup string `json:"weeklyGroup,omitempty"`
	UserID      *int64 `json:"userId,omitempty"`
	// Period is "day", "month" or "year". Month and year tasks are dated on the first day of
	// their period and are scored on their own, like a day.
	Period string `json:"period"`
}

type DailyResult struct {
	TotalScore int     `json:"totalScore"`
	TotalMax   int     `json:"totalMax"`
	Percent    float64 `json:"percent"`
	Delta      float64 `json:"delta"`
}

const (
	periodDay   = "day"
	periodMonth = "month"
	periodYear  = "year"
)

// PeriodTotal is the summed score of one month's or one year's tasks.
type PeriodTotal struct {
	Period     string
	Start      time.Time
	TotalScore int
	TotalMax   int
}

// PeriodResult is a month or year scored like a day. Once the period has ended it is settled:
// its delta moves the overall score on SettlesOn, the first day of the next period.
type PeriodResult struct {
	Period     string  `json:"period"`
	Start      string  `json:"start"`
	SettlesOn  string  `json:"settlesOn"`
	TotalScore int     `json:"totalScore"`
	TotalMax   int     `json:"totalMax"`
	Percent    float64 `json:"percent"`
	Delta      float64 `json:"delta"`
	Settled    bool    `json:"settled"`
}

// parsePeriod accepts "", "day", "month" or "year"; empty means day.
func parsePeriod(raw string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", periodDay:
		return periodDay, nil
	case periodMonth:
		return periodMonth, nil
	case periodYear:
		return periodYear, nil
	}
	return "", fmt.Errorf("invalid period %q, use day, month or year", raw)
}

// periodStart is the date a task of this period is stored on: the day itself, the 1st of the
// month, or 1 January.
func periodStart(period string, date time.Time) time.Time {
	d := normalizedDate(date)
	switch period {
	case periodMonth:
		return time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, time.UTC)
	case periodYear:
		return time.Date(d.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	}
	return d
}

// nextPeriodStart is the first day after the period that starts on start.
func nextPeriodStart(period string, start time.Time) time.Time {
	if period == periodYear {
		return start.AddDate(1, 0, 0)
	}
	return start.AddDate(0, 1, 0)
}

// buildPeriodResults scores each month and year like a day and returns the factor that the
// settled ones (whose period ended before today) apply to the overall score.
func buildPeriodResults(totals []PeriodTotal, today time.Time) ([]PeriodResult, float64) {
	results := make([]PeriodResult, 0, len(totals))
	factor := 1.0
	for _, t := range totals {
		if t.TotalMax <= 0 {
			continue
		}
		settlesOn := nextPeriodStart(t.Period, t.Start)
		percent := float64(t.TotalScore) / float64(t.TotalMax)
		res := PeriodResult{
			Period:     t.Period,
			Start:      t.Start.Format(dateLayout),
			SettlesOn:  settlesOn.Format(dateLayout),
			TotalScore: t.TotalScore,
			TotalMax:   t.TotalMax,
			Percent:    percent,
			Delta:      dayContribution(percent),
			Settled:    !settlesOn.After(today),
		}
		if res.Settled {
			factor *= 1 + res.Delta
		}
		results = append(results, res)
	}
	sort.Slice(results, func(i, j int) bool {
		if results[i].SettlesOn != results[j].SettlesOn {
			return results[i].SettlesOn < results[j].SettlesOn
		}
		return results[i].Period == periodMonth && results[j].Period != periodMonth
	})
	return results, factor
}

type User struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
}

// loadEnv pulls in local environment variables from .env files for development.
func loadEnv() {
	if err := godotenv.Load(".env"); err != nil {
		// Try repo root when running from there.
		_ = godotenv.Load("backend/.env")
	}
}

type todoStore interface {
	List(ctx context.Context, day *time.Time, period string, userID *int64) ([]Todo, error)
	Create(ctx context.Context, title string, dueDate time.Time, score, scoreMax int, weeklyGroup, period string, userID *int64) (Todo, error)
	Get(ctx context.Context, id int64, userID *int64) (Todo, error)
	Update(ctx context.Context, id int64, title *string, completed *bool, dueDate *time.Time, score *int, scoreMax *int, userID *int64) (Todo, error)
	Delete(ctx context.Context, id int64, userID *int64) error
	RecalculateDailyResult(ctx context.Context, date time.Time, userID *int64) error
	ListDailyResults(ctx context.Context, userID *int64) (map[string]DailyResult, float64, error)
	ListPeriodTotals(ctx context.Context, userID *int64) ([]PeriodTotal, error)
	DeleteWeeklyFrom(ctx context.Context, group string, from time.Time, userID *int64) error
	CreateUser(ctx context.Context, username, password string) (User, error)
	AuthenticateUser(ctx context.Context, username, password string) (User, error)
}

// sqlStore persists todos in Postgres.
type sqlStore struct {
	db *sql.DB
}

func newSQLStore(db *sql.DB) *sqlStore {
	return &sqlStore{db: db}
}

func (s *sqlStore) List(ctx context.Context, day *time.Time, period string, userID *int64) ([]Todo, error) {
	const base = `SELECT id, title, completed, due_date, score, score_max, COALESCE(weekly_group_id, ''), user_id, period FROM todos`

	clauses := []string{"period = $1"}
	args := []any{period}
	if day != nil {
		clauses = append(clauses, fmt.Sprintf("due_date = $%d", len(args)+1))
		args = append(args, day.Format(dateLayout))
	}
	if userID != nil {
		clauses = append(clauses, fmt.Sprintf("user_id = $%d", len(args)+1))
		args = append(args, *userID)
	} else {
		clauses = append(clauses, "user_id IS NULL")
	}

	query := base
	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += " ORDER BY due_date DESC, id DESC"

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var todos []Todo
	for rows.Next() {
		var (
			todo   Todo
			due    time.Time
			userID sql.NullInt64
		)
		if err := rows.Scan(&todo.ID, &todo.Title, &todo.Completed, &due, &todo.Score, &todo.ScoreMax, &todo.WeeklyGroup, &userID, &todo.Period); err != nil {
			return nil, err
		}
		if userID.Valid {
			val := userID.Int64
			todo.UserID = &val
		}
		todo.DueDate = due.Format(dateLayout)
		todos = append(todos, todo)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return todos, nil
}

func (s *sqlStore) Create(ctx context.Context, title string, dueDate time.Time, score, scoreMax int, weeklyGroup, period string, userID *int64) (Todo, error) {
	var (
		todo    Todo
		due     time.Time
		userVal sql.NullInt64
		userArg any
	)
	if userID != nil {
		userArg = *userID
	}
	err := s.db.QueryRowContext(
		ctx,
		`INSERT INTO todos (title, completed, due_date, score, score_max, weekly_group_id, user_id, period) VALUES ($1, false, $2, $3, $4, NULLIF($5, ''), $6, $7) RETURNING id, title, completed, due_date, score, score_max, COALESCE(weekly_group_id, ''), user_id, period`,
		title,
		dueDate,
		score,
		scoreMax,
		weeklyGroup,
		userArg,
		period,
	).Scan(&todo.ID, &todo.Title, &todo.Completed, &due, &todo.Score, &todo.ScoreMax, &todo.WeeklyGroup, &userVal, &todo.Period)
	if err != nil {
		return Todo{}, err
	}
	if userVal.Valid {
		val := userVal.Int64
		todo.UserID = &val
	}
	todo.DueDate = due.Format(dateLayout)
	return todo, nil
}

func (s *sqlStore) Get(ctx context.Context, id int64, userID *int64) (Todo, error) {
	var (
		todo    Todo
		due     time.Time
		userVal sql.NullInt64
	)
	query := `SELECT id, title, completed, due_date, score, score_max, COALESCE(weekly_group_id, ''), user_id, period FROM todos WHERE id = $1`
	args := []any{id}
	if userID != nil {
		query += " AND user_id = $2"
		args = append(args, *userID)
	} else {
		query += " AND user_id IS NULL"
	}
	err := s.db.QueryRowContext(ctx, query, args...).Scan(&todo.ID, &todo.Title, &todo.Completed, &due, &todo.Score, &todo.ScoreMax, &todo.WeeklyGroup, &userVal, &todo.Period)
	if errors.Is(err, sql.ErrNoRows) {
		return Todo{}, errNotFound
	}
	if err != nil {
		return Todo{}, err
	}
	if userVal.Valid {
		val := userVal.Int64
		todo.UserID = &val
	}
	todo.DueDate = due.Format(dateLayout)
	return todo, nil
}

func (s *sqlStore) Update(ctx context.Context, id int64, title *string, completed *bool, dueDate *time.Time, score *int, scoreMax *int, userID *int64) (Todo, error) {
	setClauses := []string{}
	args := []any{}
	argPos := 1

	if title != nil {
		setClauses = append(setClauses, fmt.Sprintf("title = $%d", argPos))
		args = append(args, *title)
		argPos++
	}
	if completed != nil {
		setClauses = append(setClauses, fmt.Sprintf("completed = $%d", argPos))
		args = append(args, *completed)
		argPos++
	}
	if dueDate != nil {
		setClauses = append(setClauses, fmt.Sprintf("due_date = $%d", argPos))
		args = append(args, dueDate.Format(dateLayout))
		argPos++
	}
	if score != nil {
		setClauses = append(setClauses, fmt.Sprintf("score = $%d", argPos))
		args = append(args, *score)
		argPos++
	}
	if scoreMax != nil {
		setClauses = append(setClauses, fmt.Sprintf("score_max = $%d", argPos))
		args = append(args, *scoreMax)
		argPos++
	}
	if len(setClauses) == 0 {
		return Todo{}, errors.New("nothing to update")
	}

	query := fmt.Sprintf(
		`UPDATE todos SET %s WHERE id = $%d`,
		strings.Join(setClauses, ", "),
		argPos,
	)
	args = append(args, id)
	if userID != nil {
		query += fmt.Sprintf(" AND user_id = $%d", argPos+1)
		args = append(args, *userID)
	} else {
		query += " AND user_id IS NULL"
	}
	query += ` RETURNING id, title, completed, due_date, score, score_max, COALESCE(weekly_group_id, ''), user_id, period`

	var todo Todo
	var due time.Time
	var userVal sql.NullInt64
	err := s.db.QueryRowContext(ctx, query, args...).Scan(&todo.ID, &todo.Title, &todo.Completed, &due, &todo.Score, &todo.ScoreMax, &todo.WeeklyGroup, &userVal, &todo.Period)
	if errors.Is(err, sql.ErrNoRows) {
		return Todo{}, errNotFound
	}
	if err != nil {
		return Todo{}, err
	}
	if userVal.Valid {
		val := userVal.Int64
		todo.UserID = &val
	}
	todo.DueDate = due.Format(dateLayout)
	return todo, nil
}

func (s *sqlStore) Delete(ctx context.Context, id int64, userID *int64) error {
	query := `DELETE FROM todos WHERE id = $1`
	args := []any{id}
	if userID != nil {
		query += " AND user_id = $2"
		args = append(args, *userID)
	} else {
		query += " AND user_id IS NULL"
	}
	result, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return errNotFound
	}
	return nil
}

func dayContribution(percent float64) float64 {
	switch {
	case percent <= 0:
		return -0.2
	case percent < 0.5:
		return -(0.5 - percent) * 0.4
	case percent >= 1:
		return 0.2
	case percent > 0.5:
		return (percent - 0.5) * 0.4
	default:
		return 0
	}
}

func (s *sqlStore) RecalculateDailyResult(ctx context.Context, date time.Time, userID *int64) error {
	target := normalizedDate(date)
	dateStr := target.Format(dateLayout)
	if !shouldTrackDaily(target) {
		if userID != nil {
			_, err := s.db.ExecContext(ctx, `DELETE FROM user_daily_results WHERE date = $1 AND user_id = $2`, dateStr, *userID)
			return err
		}
		_, err := s.db.ExecContext(ctx, `DELETE FROM daily_results WHERE date = $1`, dateStr)
		return err
	}
	var (
		totalScore sql.NullInt64
		totalMax   sql.NullInt64
	)
	var err error
	if userID != nil {
		err = s.db.QueryRowContext(
			ctx,
			`SELECT COALESCE(SUM(score), 0), COALESCE(SUM(score_max), 0) FROM todos WHERE due_date = $1 AND user_id = $2 AND period = 'day'`,
			dateStr,
			*userID,
		).Scan(&totalScore, &totalMax)
	} else {
		err = s.db.QueryRowContext(
			ctx,
			`SELECT COALESCE(SUM(score), 0), COALESCE(SUM(score_max), 0) FROM todos WHERE due_date = $1 AND user_id IS NULL AND period = 'day'`,
			dateStr,
		).Scan(&totalScore, &totalMax)
	}
	if err != nil {
		return err
	}
	if totalMax.Int64 == 0 {
		if userID != nil {
			_, err = s.db.ExecContext(ctx, `DELETE FROM user_daily_results WHERE date = $1 AND user_id = $2`, dateStr, *userID)
			return err
		}
		_, err = s.db.ExecContext(ctx, `DELETE FROM daily_results WHERE date = $1`, dateStr)
		return err
	}
	percent := float64(totalScore.Int64) / float64(totalMax.Int64)
	delta := dayContribution(percent)
	if userID != nil {
		_, err = s.db.ExecContext(
			ctx,
			`INSERT INTO user_daily_results (user_id, date, total_score, total_max, percent, delta)
			 VALUES ($1, $2, $3, $4, $5, $6)
			 ON CONFLICT (user_id, date) DO UPDATE
			 SET total_score = EXCLUDED.total_score,
			     total_max = EXCLUDED.total_max,
			     percent = EXCLUDED.percent,
			     delta = EXCLUDED.delta`,
			*userID,
			dateStr,
			totalScore.Int64,
			totalMax.Int64,
			percent,
			delta,
		)
		return err
	}
	_, err = s.db.ExecContext(
		ctx,
		`INSERT INTO daily_results (date, total_score, total_max, percent, delta)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (date) DO UPDATE
		 SET total_score = EXCLUDED.total_score,
		     total_max = EXCLUDED.total_max,
		     percent = EXCLUDED.percent,
		     delta = EXCLUDED.delta`,
		dateStr,
		totalScore.Int64,
		totalMax.Int64,
		percent,
		delta,
	)
	return err
}

func (s *sqlStore) ListDailyResults(ctx context.Context, userID *int64) (map[string]DailyResult, float64, error) {
	var (
		rows *sql.Rows
		err  error
	)
	if userID != nil {
		rows, err = s.db.QueryContext(
			ctx,
			`SELECT date, total_score, total_max, percent, delta FROM user_daily_results WHERE user_id = $1 ORDER BY date`,
			*userID,
		)
	} else {
		rows, err = s.db.QueryContext(
			ctx,
			`SELECT date, total_score, total_max, percent, delta FROM daily_results ORDER BY date`,
		)
	}
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	results := make(map[string]DailyResult)
	overall := 1.0
	for rows.Next() {
		var (
			dateVal time.Time
			res     DailyResult
		)
		if err := rows.Scan(&dateVal, &res.TotalScore, &res.TotalMax, &res.Percent, &res.Delta); err != nil {
			return nil, 0, err
		}
		if !shouldTrackDaily(dateVal) {
			continue
		}
		key := normalizedDate(dateVal).Format(dateLayout)
		results[key] = res
		overall *= 1 + res.Delta
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if overall < 0 {
		overall = 0
	}
	return results, overall, nil
}

func (s *sqlStore) ListPeriodTotals(ctx context.Context, userID *int64) ([]PeriodTotal, error) {
	query := `SELECT period, due_date, COALESCE(SUM(score), 0), COALESCE(SUM(score_max), 0) FROM todos WHERE period IN ('month', 'year')`
	args := []any{}
	if userID != nil {
		query += " AND user_id = $1"
		args = append(args, *userID)
	} else {
		query += " AND user_id IS NULL"
	}
	query += " GROUP BY period, due_date ORDER BY due_date"
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var totals []PeriodTotal
	for rows.Next() {
		var t PeriodTotal
		if err := rows.Scan(&t.Period, &t.Start, &t.TotalScore, &t.TotalMax); err != nil {
			return nil, err
		}
		t.Start = normalizedDate(t.Start)
		totals = append(totals, t)
	}
	return totals, rows.Err()
}

func (s *sqlStore) DeleteWeeklyFrom(ctx context.Context, group string, from time.Time, userID *int64) error {
	target := normalizedDate(from)
	if strings.TrimSpace(group) == "" {
		return errors.New("weekly group is required")
	}
	var (
		rows *sql.Rows
		err  error
	)
	if userID != nil {
		rows, err = s.db.QueryContext(
			ctx,
			`SELECT DISTINCT due_date FROM todos WHERE weekly_group_id = $1 AND due_date >= $2 AND user_id = $3`,
			group,
			target.Format(dateLayout),
			*userID,
		)
	} else {
		rows, err = s.db.QueryContext(
			ctx,
			`SELECT DISTINCT due_date FROM todos WHERE weekly_group_id = $1 AND due_date >= $2 AND user_id IS NULL`,
			group,
			target.Format(dateLayout),
		)
	}
	if err != nil {
		return err
	}
	var dates []time.Time
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			rows.Close()
			return err
		}
		dates = append(dates, d)
	}
	rows.Close()
	deleteQuery := `DELETE FROM todos WHERE weekly_group_id = $1 AND due_date >= $2`
	args := []any{group, target.Format(dateLayout)}
	if userID != nil {
		deleteQuery += " AND user_id = $3"
		args = append(args, *userID)
	} else {
		deleteQuery += " AND user_id IS NULL"
	}
	if _, err := s.db.ExecContext(ctx, deleteQuery, args...); err != nil {
		return err
	}
	for _, d := range dates {
		if err := s.RecalculateDailyResult(ctx, d, userID); err != nil {
			log.Printf("recalculate daily (weekly delete): %v", err)
		}
	}
	return nil
}

func (s *sqlStore) CreateUser(ctx context.Context, username, password string) (User, error) {
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}
	var user User
	err = s.db.QueryRowContext(
		ctx,
		`INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username`,
		strings.TrimSpace(username),
		string(hashed),
	).Scan(&user.ID, &user.Username)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			return User{}, fmt.Errorf("username already exists")
		}
		return User{}, err
	}
	return user, nil
}

func (s *sqlStore) AuthenticateUser(ctx context.Context, username, password string) (User, error) {
	var (
		user   User
		hashed string
	)
	err := s.db.QueryRowContext(
		ctx,
		`SELECT id, username, password_hash FROM users WHERE username = $1`,
		strings.TrimSpace(username),
	).Scan(&user.ID, &user.Username, &hashed)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, errUnauthorized
	}
	if err != nil {
		return User{}, err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(hashed), []byte(password)); err != nil {
		return User{}, errUnauthorized
	}
	return user, nil
}

// memoryStore keeps todos in-memory; useful while the database is disabled.
type memoryStore struct {
	mu        sync.RWMutex
	seq       int64
	userSeq   int64
	items     map[int64]Todo
	daily     map[string]DailyResult
	userDaily map[int64]map[string]DailyResult
	users     map[int64]userRecord
}

type userRecord struct {
	User
	PasswordHash string
}

func newMemoryStore() *memoryStore {
	return &memoryStore{
		items:     make(map[int64]Todo),
		daily:     make(map[string]DailyResult),
		userDaily: make(map[int64]map[string]DailyResult),
		users:     make(map[int64]userRecord),
	}
}

// todoPeriod reads a task's period, treating an unset one as a day.
func todoPeriod(t Todo) string {
	if t.Period == "" {
		return periodDay
	}
	return t.Period
}

func (m *memoryStore) List(ctx context.Context, day *time.Time, period string, userID *int64) ([]Todo, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	var filtered []Todo
	for _, todo := range m.items {
		if userID != nil {
			if todo.UserID == nil || *todo.UserID != *userID {
				continue
			}
		} else if todo.UserID != nil {
			continue
		}
		if todoPeriod(todo) != period {
			continue
		}
		if day != nil {
			if todo.DueDate != day.Format(dateLayout) {
				continue
			}
		}
		filtered = append(filtered, todo)
	}

	sort.Slice(filtered, func(i, j int) bool {
		if filtered[i].DueDate == filtered[j].DueDate {
			return filtered[i].ID > filtered[j].ID
		}
		return filtered[i].DueDate > filtered[j].DueDate
	})
	return filtered, nil
}

func (m *memoryStore) Create(ctx context.Context, title string, dueDate time.Time, score, scoreMax int, weeklyGroup, period string, userID *int64) (Todo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.seq++
	todo := Todo{
		ID:          m.seq,
		Title:       title,
		DueDate:     dueDate.Format(dateLayout),
		Score:       score,
		ScoreMax:    scoreMax,
		Completed:   false,
		WeeklyGroup: weeklyGroup,
		Period:      period,
	}
	if userID != nil {
		val := *userID
		todo.UserID = &val
	}
	m.items[todo.ID] = todo
	return todo, nil
}

func (m *memoryStore) Get(ctx context.Context, id int64, userID *int64) (Todo, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	todo, ok := m.items[id]
	if !ok {
		return Todo{}, errNotFound
	}
	if userID != nil {
		if todo.UserID == nil || *todo.UserID != *userID {
			return Todo{}, errNotFound
		}
	} else if todo.UserID != nil {
		return Todo{}, errNotFound
	}
	return todo, nil
}

func (m *memoryStore) Update(ctx context.Context, id int64, title *string, completed *bool, dueDate *time.Time, score *int, scoreMax *int, userID *int64) (Todo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	todo, ok := m.items[id]
	if !ok {
		return Todo{}, errNotFound
	}
	if userID != nil {
		if todo.UserID == nil || *todo.UserID != *userID {
			return Todo{}, errNotFound
		}
	} else if todo.UserID != nil {
		return Todo{}, errNotFound
	}
	if title != nil {
		todo.Title = *title
	}
	if completed != nil {
		todo.Completed = *completed
	}
	if dueDate != nil {
		todo.DueDate = dueDate.Format(dateLayout)
	}
	if score != nil {
		todo.Score = *score
	}
	if scoreMax != nil {
		todo.ScoreMax = *scoreMax
	}
	m.items[id] = todo
	return todo, nil
}

func (m *memoryStore) Delete(ctx context.Context, id int64, userID *int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	todo, ok := m.items[id]
	if !ok {
		return errNotFound
	}
	if userID != nil {
		if todo.UserID == nil || *todo.UserID != *userID {
			return errNotFound
		}
	} else if todo.UserID != nil {
		return errNotFound
	}
	delete(m.items, id)
	return nil
}

func (m *memoryStore) RecalculateDailyResult(ctx context.Context, date time.Time, userID *int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := normalizedDate(date).Format(dateLayout)
	targetMap := m.daily
	if userID != nil {
		if _, ok := m.userDaily[*userID]; !ok {
			m.userDaily[*userID] = make(map[string]DailyResult)
		}
		targetMap = m.userDaily[*userID]
	}
	if !shouldTrackDaily(date) {
		delete(targetMap, key)
		return nil
	}
	totalScore := 0
	totalMax := 0
	for _, todo := range m.items {
		if todo.DueDate != key || todoPeriod(todo) != periodDay {
			continue
		}
		if userID != nil {
			if todo.UserID == nil || *todo.UserID != *userID {
				continue
			}
		} else if todo.UserID != nil {
			continue
		}
		totalScore += todo.Score
		totalMax += todo.ScoreMax
	}
	if totalMax == 0 {
		delete(targetMap, key)
		return nil
	}
	percent := float64(totalScore) / float64(totalMax)
	delta := dayContribution(percent)
	targetMap[key] = DailyResult{
		TotalScore: totalScore,
		TotalMax:   totalMax,
		Percent:    percent,
		Delta:      delta,
	}
	return nil
}

func (m *memoryStore) ListDailyResults(ctx context.Context, userID *int64) (map[string]DailyResult, float64, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	source := m.daily
	if userID != nil {
		source = m.userDaily[*userID]
		if source == nil {
			source = make(map[string]DailyResult)
		}
	}
	results := make(map[string]DailyResult, len(source))
	overall := 1.0
	keys := make([]string, 0, len(source))
	for key := range source {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		value := source[key]
		results[key] = value
		overall *= 1 + value.Delta
	}
	if overall < 0 {
		overall = 0
	}
	return results, overall, nil
}

func (m *memoryStore) ListPeriodTotals(ctx context.Context, userID *int64) ([]PeriodTotal, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	byKey := map[string]*PeriodTotal{}
	for _, todo := range m.items {
		period := todoPeriod(todo)
		if period == periodDay {
			continue
		}
		if userID != nil {
			if todo.UserID == nil || *todo.UserID != *userID {
				continue
			}
		} else if todo.UserID != nil {
			continue
		}
		start, err := parseStoreDate(todo.DueDate)
		if err != nil {
			continue
		}
		key := period + ":" + todo.DueDate
		t, ok := byKey[key]
		if !ok {
			t = &PeriodTotal{Period: period, Start: start}
			byKey[key] = t
		}
		t.TotalScore += todo.Score
		t.TotalMax += todo.ScoreMax
	}
	totals := make([]PeriodTotal, 0, len(byKey))
	for _, t := range byKey {
		totals = append(totals, *t)
	}
	sort.Slice(totals, func(i, j int) bool { return totals[i].Start.Before(totals[j].Start) })
	return totals, nil
}

func (m *memoryStore) DeleteWeeklyFrom(ctx context.Context, group string, from time.Time, userID *int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(group) == "" {
		return errors.New("weekly group is required")
	}
	fromKey := normalizedDate(from).Format(dateLayout)
	affected := make(map[string]struct{})
	for id, todo := range m.items {
		if todo.WeeklyGroup != group {
			continue
		}
		if userID != nil {
			if todo.UserID == nil || *todo.UserID != *userID {
				continue
			}
		} else if todo.UserID != nil {
			continue
		}
		if todo.DueDate < fromKey {
			continue
		}
		affected[todo.DueDate] = struct{}{}
		delete(m.items, id)
	}
	for key := range affected {
		date, err := parseStoreDate(key)
		if err != nil {
			continue
		}
		if !shouldTrackDaily(date) {
			if userID != nil {
				if store, ok := m.userDaily[*userID]; ok {
					delete(store, key)
				}
			} else {
				delete(m.daily, key)
			}
			continue
		}
		totalScore := 0
		totalMax := 0
		for _, todo := range m.items {
			if todo.DueDate == key && todoPeriod(todo) == periodDay {
				if userID != nil {
					if todo.UserID == nil || *todo.UserID != *userID {
						continue
					}
				} else if todo.UserID != nil {
					continue
				}
				totalScore += todo.Score
				totalMax += todo.ScoreMax
			}
		}
		if totalMax == 0 {
			if userID != nil {
				if store, ok := m.userDaily[*userID]; ok {
					delete(store, key)
				}
			} else {
				delete(m.daily, key)
			}
			continue
		}
		percent := float64(totalScore) / float64(totalMax)
		target := m.daily
		if userID != nil {
			if _, ok := m.userDaily[*userID]; !ok {
				m.userDaily[*userID] = make(map[string]DailyResult)
			}
			target = m.userDaily[*userID]
		}
		target[key] = DailyResult{
			TotalScore: totalScore,
			TotalMax:   totalMax,
			Percent:    percent,
			Delta:      dayContribution(percent),
		}
	}
	return nil
}

func (m *memoryStore) CreateUser(ctx context.Context, username, password string) (User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	username = strings.TrimSpace(username)
	if username == "" {
		return User{}, errors.New("username required")
	}
	for _, user := range m.users {
		if strings.EqualFold(user.Username, username) {
			return User{}, fmt.Errorf("username already exists")
		}
	}
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}
	m.userSeq++
	user := User{ID: m.userSeq, Username: username}
	m.users[user.ID] = userRecord{User: user, PasswordHash: string(hashed)}
	return user, nil
}

func (m *memoryStore) AuthenticateUser(ctx context.Context, username, password string) (User, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, record := range m.users {
		if record.Username == strings.TrimSpace(username) {
			if bcrypt.CompareHashAndPassword([]byte(record.PasswordHash), []byte(password)) != nil {
				return User{}, errUnauthorized
			}
			return record.User, nil
		}
	}
	return User{}, errUnauthorized
}

type app struct {
	store todoStore
}

func main() {
	loadEnv()

	var store todoStore
	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		log.Println("DATABASE_URL not set; using in-memory store (data will reset on restart).")
		store = newMemoryStore()
	} else {
		db, err := sql.Open("postgres", dbURL)
		if err != nil {
			log.Fatalf("open database: %v", err)
		}
		defer db.Close()

		if err := db.Ping(); err != nil {
			log.Fatalf("connect to database: %v", err)
		}
		if err := database.EnsureSchema(db); err != nil {
			log.Fatalf("ensure schema: %v", err)
		}
		store = newSQLStore(db)
	}

	app := &app{store: store}
	mux := http.NewServeMux()
	mux.HandleFunc("/auth/register", app.registerHandler)
	mux.HandleFunc("/auth/login", app.loginHandler)
	mux.HandleFunc("/todos", app.todoCollectionHandler)
	mux.HandleFunc("/todos/", app.todoItemHandler)
	mux.HandleFunc("/stats", app.statsHandler)

	handler := withCORS(mux)
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	addr := ":" + port
	log.Printf("Serving API on %s\n", addr)
	log.Fatal(http.ListenAndServe(addr, handler))
}

func (a *app) registerHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodOptions:
		writeCORSHeaders(w, http.MethodPost)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodPost:
		var payload struct {
			Username        string `json:"username"`
			Password        string `json:"password"`
			ConfirmPassword string `json:"confirmPassword"`
		}
		if err := decodeJSON(r, &payload); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if strings.TrimSpace(payload.Username) == "" {
			writeError(w, http.StatusBadRequest, errors.New("username is required"))
			return
		}
		if payload.Password == "" {
			writeError(w, http.StatusBadRequest, errors.New("password is required"))
			return
		}
		if payload.ConfirmPassword != "" && payload.Password != payload.ConfirmPassword {
			writeError(w, http.StatusBadRequest, errors.New("passwords do not match"))
			return
		}
		user, err := a.store.CreateUser(r.Context(), payload.Username, payload.Password)
		if err != nil {
			status := http.StatusInternalServerError
			if strings.Contains(strings.ToLower(err.Error()), "exists") {
				status = http.StatusConflict
			} else if errors.Is(err, errUnauthorized) {
				status = http.StatusUnauthorized
			}
			writeError(w, status, err)
			return
		}
		writeJSON(w, http.StatusCreated, user)
	default:
		writeError(w, http.StatusMethodNotAllowed, errors.New("method not allowed"))
	}
}

func (a *app) loginHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodOptions:
		writeCORSHeaders(w, http.MethodPost)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodPost:
		var payload struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &payload); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		user, err := a.store.AuthenticateUser(r.Context(), payload.Username, payload.Password)
		if errors.Is(err, errUnauthorized) {
			writeError(w, http.StatusUnauthorized, errors.New("invalid username or password"))
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, user)
	default:
		writeError(w, http.StatusMethodNotAllowed, errors.New("method not allowed"))
	}
}

func (a *app) todoCollectionHandler(w http.ResponseWriter, r *http.Request) {
	userID, err := parseUserID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	switch r.Method {
	case http.MethodOptions:
		writeCORSHeaders(w, http.MethodGet, http.MethodPost)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodGet:
		var dayPtr *time.Time
		if dateStr := strings.TrimSpace(r.URL.Query().Get("date")); dateStr != "" {
			day, err := parseAPIDate(dateStr)
			if err != nil {
				writeError(w, http.StatusBadRequest, err)
				return
			}
			dayPtr = &day
		}
		period, err := parsePeriod(r.URL.Query().Get("period"))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if dayPtr != nil {
			start := periodStart(period, *dayPtr)
			dayPtr = &start
		}
		todos, err := a.store.List(r.Context(), dayPtr, period, userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, todos)
	case http.MethodPost:
		var payload struct {
			Title       string `json:"title"`
			DueDate     string `json:"dueDate"`
			Score       int    `json:"score"`
			ScoreMax    int    `json:"scoreMax"`
			WeeklyGroup string `json:"weeklyGroup"`
			Period      string `json:"period"`
		}
		if err := decodeJSON(r, &payload); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if strings.TrimSpace(payload.Title) == "" {
			writeError(w, http.StatusBadRequest, errors.New("title is required"))
			return
		}
		if err := validateScorePair(payload.Score, payload.ScoreMax); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		period, err := parsePeriod(payload.Period)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		dueDate, err := resolveDueDate(payload.DueDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		dueDate = periodStart(period, dueDate)
		weeklyGroup := payload.WeeklyGroup
		if period != periodDay {
			weeklyGroup = ""
		}
		todo, err := a.store.Create(r.Context(), payload.Title, dueDate, payload.Score, payload.ScoreMax, weeklyGroup, period, userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if err := a.store.RecalculateDailyResult(r.Context(), dueDate, userID); err != nil {
			log.Printf("recalculate daily result: %v", err)
		}
		writeJSON(w, http.StatusCreated, todo)
	default:
		writeError(w, http.StatusMethodNotAllowed, errors.New("method not allowed"))
	}
}

func (a *app) statsHandler(w http.ResponseWriter, r *http.Request) {
	userID, err := parseUserID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	switch r.Method {
	case http.MethodOptions:
		writeCORSHeaders(w, http.MethodGet)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodGet:
		results, overall, err := a.store.ListDailyResults(r.Context(), userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		totals, err := a.store.ListPeriodTotals(r.Context(), userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		periodResults, factor := buildPeriodResults(totals, todayUTC())
		overall *= factor
		if overall < 0 {
			overall = 0
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"dailyResults":  results,
			"periodResults": periodResults,
			"overallScore":  overall,
		})
	default:
		writeError(w, http.StatusMethodNotAllowed, errors.New("method not allowed"))
	}
}

func (a *app) todoItemHandler(w http.ResponseWriter, r *http.Request) {
	userID, parseErr := parseUserID(r)
	if parseErr != nil {
		writeError(w, http.StatusBadRequest, parseErr)
		return
	}
	idStr := strings.TrimPrefix(r.URL.Path, "/todos/")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("invalid id %q", idStr))
		return
	}

	switch r.Method {
	case http.MethodOptions:
		writeCORSHeaders(w, http.MethodGet, http.MethodPut, http.MethodDelete)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodGet:
		todo, err := a.store.Get(r.Context(), id, userID)
		if errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, todo)
	case http.MethodPut:
		original, err := a.store.Get(r.Context(), id, userID)
		if errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		var payload struct {
			Title     *string `json:"title"`
			Completed *bool   `json:"completed"`
			DueDate   *string `json:"dueDate"`
			Score     *int    `json:"score"`
			ScoreMax  *int    `json:"scoreMax"`
		}
		if err := decodeJSON(r, &payload); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if payload.Title == nil && payload.Completed == nil && payload.DueDate == nil && payload.Score == nil && payload.ScoreMax == nil {
			writeError(w, http.StatusBadRequest, errors.New("nothing to update"))
			return
		}
		var duePtr *time.Time
		if payload.DueDate != nil {
			due, err := parseAPIDate(*payload.DueDate)
			if err != nil {
				writeError(w, http.StatusBadRequest, err)
				return
			}
			duePtr = &due
		}
		if payload.Score != nil || payload.ScoreMax != nil {
			currentScore := original.Score
			currentScoreMax := original.ScoreMax
			if payload.Score != nil {
				currentScore = *payload.Score
			}
			if payload.ScoreMax != nil {
				currentScoreMax = *payload.ScoreMax
			}
			if err := validateScorePair(currentScore, currentScoreMax); err != nil {
				writeError(w, http.StatusBadRequest, err)
				return
			}
		}
		todo, err := a.store.Update(r.Context(), id, payload.Title, payload.Completed, duePtr, payload.Score, payload.ScoreMax, userID)
		if errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		oldDue, errOld := parseStoreDate(original.DueDate)
		if errOld == nil {
			if err := a.store.RecalculateDailyResult(r.Context(), oldDue, userID); err != nil {
				log.Printf("recalculate daily (old): %v", err)
			}
		}
		newDue, errNew := parseStoreDate(todo.DueDate)
		if errNew == nil && (errOld != nil || !newDue.Equal(oldDue)) {
			if err := a.store.RecalculateDailyResult(r.Context(), newDue, userID); err != nil {
				log.Printf("recalculate daily (new): %v", err)
			}
		} else if errNew == nil && errOld == nil && newDue.Equal(oldDue) {
			if err := a.store.RecalculateDailyResult(r.Context(), newDue, userID); err != nil {
				log.Printf("recalculate daily: %v", err)
			}
		}
		writeJSON(w, http.StatusOK, todo)
	case http.MethodDelete:
		future := strings.EqualFold(r.URL.Query().Get("future"), "true")
		existing, err := a.store.Get(r.Context(), id, userID)
		if errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if future && strings.TrimSpace(existing.WeeklyGroup) != "" {
			if due, err := parseStoreDate(existing.DueDate); err == nil {
				if err := a.store.DeleteWeeklyFrom(r.Context(), existing.WeeklyGroup, due, userID); err != nil {
					writeError(w, http.StatusInternalServerError, err)
					return
				}
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if err := a.store.Delete(r.Context(), id, userID); errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		} else if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if due, err := parseStoreDate(existing.DueDate); err == nil {
			if err := a.store.RecalculateDailyResult(r.Context(), due, userID); err != nil {
				log.Printf("recalculate daily (delete): %v", err)
			}
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		writeError(w, http.StatusMethodNotAllowed, errors.New("method not allowed"))
	}
}

func decodeJSON(r *http.Request, v any) error {
	defer r.Body.Close()
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return fmt.Errorf("decode json: %w", err)
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	writeCORSHeaders(w)
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, map[string]string{"error": err.Error()})
}

func resolveDueDate(input string) (time.Time, error) {
	if strings.TrimSpace(input) == "" {
		return todayUTC(), nil
	}
	return parseAPIDate(input)
}

func parseAPIDate(value string) (time.Time, error) {
	t, err := time.Parse(dateLayout, value)
	if err != nil {
		return time.Time{}, fmt.Errorf("invalid date %q, use YYYY-MM-DD", value)
	}
	return t, nil
}

func parseStoreDate(value string) (time.Time, error) {
	return time.Parse(dateLayout, value)
}

func parseUserID(r *http.Request) (*int64, error) {
	raw := strings.TrimSpace(r.Header.Get("X-User-ID"))
	if raw == "" {
		raw = strings.TrimSpace(r.URL.Query().Get("userId"))
	}
	if raw == "" {
		return nil, nil
	}
	val, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || val <= 0 {
		return nil, fmt.Errorf("invalid user id")
	}
	return &val, nil
}

func todayUTC() time.Time {
	now := time.Now().UTC()
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

func normalizedDate(t time.Time) time.Time {
	tt := t.UTC()
	return time.Date(tt.Year(), tt.Month(), tt.Day(), 0, 0, 0, 0, time.UTC)
}

func shouldTrackDaily(date time.Time) bool {
	target := normalizedDate(date)
	return target.Before(todayUTC())
}

// maxScoreMax is the highest max score a task can have.
const maxScoreMax = 50

func validateScorePair(score, scoreMax int) error {
	if scoreMax <= 0 || scoreMax > maxScoreMax {
		return fmt.Errorf("scoreMax must be between 1 and %d", maxScoreMax)
	}
	if score < 0 {
		return errors.New("score cannot be negative")
	}
	if score > scoreMax {
		return errors.New("score cannot exceed scoreMax")
	}
	return nil
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeCORSHeaders(w)
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeCORSHeaders(w http.ResponseWriter, methods ...string) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-User-ID")
	if len(methods) == 0 {
		methods = []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions}
	}
	w.Header().Set("Access-Control-Allow-Methods", strings.Join(methods, ", "))
}
