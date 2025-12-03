package main

import (
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"

	"github.com/ahmed.alali/step-by-step/backend/internal/database"
	"github.com/lib/pq"
)

func main() {
	var dsn string
	flag.StringVar(&dsn, "dsn", "", "Postgres connection string for the target database (defaults to DATABASE_URL)")
	flag.Parse()

	if strings.TrimSpace(dsn) == "" {
		dsn = strings.TrimSpace(os.Getenv("DATABASE_URL"))
	}
	if dsn == "" {
		log.Fatal("please provide --dsn or set DATABASE_URL so the setup tool knows where to connect")
	}

	if err := setupDatabase(dsn); err != nil {
		log.Fatalf("setup failed: %v", err)
	}
	log.Println("Database is ready.")
}

func setupDatabase(targetDSN string) error {
	adminDSN, dbName, err := buildAdminDSN(targetDSN)
	if err != nil {
		log.Printf("setup: could not build admin DSN (%v); skipping create-database step", err)
	} else {
		adminDB, err := sql.Open("postgres", adminDSN)
		if err != nil {
			log.Printf("setup: admin connection failed (%v); skipping create-database step", err)
		} else {
			defer adminDB.Close()
			if err := createDatabaseIfNeeded(adminDB, dbName); err != nil {
				if isPermissionError(err) {
					log.Printf("setup: insufficient privileges to create database (continuing): %v", err)
				} else {
					return err
				}
			}
		}
	}

	targetDB, err := sql.Open("postgres", targetDSN)
	if err != nil {
		return fmt.Errorf("connect to target database: %w", err)
	}
	defer targetDB.Close()

	if err := database.EnsureSchema(targetDB); err != nil {
		return fmt.Errorf("ensure schema: %w", err)
	}
	return nil
}

func buildAdminDSN(targetDSN string) (string, string, error) {
	parsed, err := url.Parse(targetDSN)
	if err != nil {
		return "", "", fmt.Errorf("parse dsn: %w", err)
	}
	dbName := strings.TrimPrefix(parsed.Path, "/")
	if dbName == "" {
		return "", "", errors.New("target DSN must include a database name")
	}
	admin := *parsed
	admin.Path = "/postgres"
	return admin.String(), dbName, nil
}

func createDatabaseIfNeeded(db *sql.DB, name string) error {
	const existsQuery = `SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1)`
	var exists bool
	if err := db.QueryRow(existsQuery, name).Scan(&exists); err != nil {
		return fmt.Errorf("check database: %w", err)
	}
	if exists {
		return nil
	}
	query := fmt.Sprintf("CREATE DATABASE %s", pq.QuoteIdentifier(name))
	if _, err := db.Exec(query); err != nil {
		return fmt.Errorf("create database %q: %w", name, err)
	}
	return nil
}

func isPermissionError(err error) bool {
	var pqErr *pq.Error
	if errors.As(err, &pqErr) {
		if pqErr.Code == "42501" || pqErr.Code.Class() == "28" {
			return true
		}
	}
	return strings.Contains(strings.ToLower(err.Error()), "permission")
}
