// Command migrate applies or rolls back the SQL files in ./migrations.
//
// Usage:
//
//	migrate              apply every pending migration
//	migrate up           same as above
//	migrate down [N]     roll back the last N migrations (default 1)
//	migrate version      print the current version
//	migrate force V      set the recorded version after repairing a failed migration
package main

import (
	"log"
	"os"

	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/db"
)

func main() {
	cfg, err := config.LoadDatabase()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}
	message, err := db.MigrateCommand("migrations", cfg.PostgresURL, os.Args[1:])
	if err != nil {
		log.Fatalf("migrate: %v", err)
	}
	log.Println(message)
}
