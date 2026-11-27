package store

import "finanzas/internal/summary"

type Month struct {
	ID    int64 `json:"id"`
	Year  int   `json:"year"`
	Month int   `json:"month"`
}

type FixedExpense struct {
	ID       int64  `json:"id"`
	MonthID  int64  `json:"monthId"`
	Category string `json:"category"`
	Concept  string `json:"concept"`
	DueDate  string `json:"dueDate"`
	Amount   int    `json:"amount"`
	Status   string `json:"status"`
}

type Income struct {
	ID      int64  `json:"id"`
	MonthID int64  `json:"monthId"`
	Source  string `json:"source"`
	Amount  int    `json:"amount"`
	Status  string `json:"status"`
}

type Contribution struct {
	ID       int64 `json:"id"`
	MonthID  int64 `json:"monthId"`
	Quincena int   `json:"quincena"`
	Amount   int   `json:"amount"`
}

type VariableExpense struct {
	ID       int64  `json:"id"`
	MonthID  int64  `json:"monthId"`
	Date     string `json:"date"`
	Concept  string `json:"concept"`
	Category string `json:"category"`
	Amount   int    `json:"amount"`
}

type FixedTemplate struct {
	ID            int64  `json:"id"`
	Category      string `json:"category"`
	Concept       string `json:"concept"`
	DueDay        int    `json:"dueDay"`
	DefaultAmount int    `json:"defaultAmount"`
	Active        bool   `json:"active"`
}

type IncomeTemplate struct {
	ID            int64  `json:"id"`
	Source        string `json:"source"`
	DefaultAmount int    `json:"defaultAmount"`
	Active        bool   `json:"active"`
}

type MonthDetail struct {
	Month         Month             `json:"month"`
	Fixed         []FixedExpense    `json:"fixed"`
	Incomes       []Income          `json:"incomes"`
	Contributions []Contribution    `json:"contributions"`
	Variable      []VariableExpense `json:"variable"`
	Summary       summary.Summary   `json:"summary"`
}
