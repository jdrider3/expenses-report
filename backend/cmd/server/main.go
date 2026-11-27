package main

import (
	"flag"
	"log"
	"net/http"

	"finanzas/internal/api"
	"finanzas/internal/db"
	"finanzas/internal/store"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "listen address (localhost only by default: no auth yet)")
	dbPath := flag.String("db", "data/finanzas.db", "SQLite file path")
	flag.Parse()

	d, err := db.Open(*dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer d.Close()

	a := &api.API{S: store.New(d)}
	log.Printf("API escuchando en http://%s (db: %s)", *addr, *dbPath)
	log.Fatal(http.ListenAndServe(*addr, a.Handler()))
}
