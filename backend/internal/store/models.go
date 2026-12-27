package store

import "finanzas/internal/summary"

// What a user can do with a board.
const (
	AccessOwner = "owner"
	AccessEdit  = "edit" // everything inside the board, nothing about the board itself
	AccessView  = "view" // read only
)

// Share lets one more person open a board. Email is what the owner typed; it says nothing about whether an account
// with it exists.
type Share struct {
	ID    int64  `json:"id"`
	Email string `json:"email"`
	Mode  string `json:"mode"`
}

// Board is a separate set of finances of a user.
type Board struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Icon is one of BoardIcons.
	Icon string `json:"icon"`
	// Access is what the user asking can do: owner, edit or view.
	Access string `json:"access"`
	// Owner names who shared the board (email, or username without one); empty on the user's own.
	Owner string `json:"owner,omitempty"`
}

type Month struct {
	ID    int64 `json:"id"`
	Year  int   `json:"year"`
	Month int   `json:"month"`
	// SavingsBase is the month's fixed Ahorro (ahorro fijo): it comes off the Saldo. It starts as the plantilla's
	// amount and can be changed until the month is closed.
	SavingsBase int `json:"savingsBase"`
	// ClosedAt is set once the month is closed; a closed month is read-only.
	ClosedAt string `json:"closedAt,omitempty"`
}

// Where the final Saldo of a closed month goes.
const (
	DestAhorro    = "Ahorro"    // added to the month's Ahorro
	DestSiguiente = "Siguiente" // becomes an income at the start of the next month
)

// CarrySource is the concept of the income created in the next month by a close.
const CarrySource = "Saldo del mes anterior"

// CloseReport is the snapshot stored when a month is closed.
type CloseReport struct {
	Summary      summary.Summary `json:"summary"`
	Destination  string          `json:"destination"`
	AhorroBase   int             `json:"ahorroBase"`
	AhorroCierre int             `json:"ahorroCierre"`
	AhorroMeta   int             `json:"ahorroMeta"`
	// Incomes still Pendiente at close time (a warning, not a blocker).
	PendingIncomes []string `json:"pendingIncomes"`
}

// SavingsSettings is the plantilla for Ahorro: the default base for new months and the goal.
type SavingsSettings struct {
	DefaultBase int `json:"defaultBase"`
	Goal        int `json:"goal"`
}

type FixedExpense struct {
	ID       int64  `json:"id"`
	MonthID  int64  `json:"monthId"`
	Category string `json:"category"`
	Concept  string `json:"concept"`
	DueDate  string `json:"dueDate"`
	Amount   int    `json:"amount"`
	Status   string `json:"status"`
	// DebtID marks a debt's cuota: only its status can change here.
	DebtID int64 `json:"debtId,omitempty"`
}

type Income struct {
	ID      int64  `json:"id"`
	MonthID int64  `json:"monthId"`
	Source  string `json:"source"`
	Amount  int    `json:"amount"`
	Status  string `json:"status"`
	// Carry marks the income created by closing the previous month with its Saldo sent to this month.
	Carry bool `json:"carry"`
}

type Contribution struct {
	ID       int64 `json:"id"`
	MonthID  int64 `json:"monthId"`
	Quincena int   `json:"quincena"`
	Amount   int   `json:"amount"`
}

// Fund frequencies: how the budget for Gastos del día a día is contributed.
const (
	Quincenal = "Quincenal" // two contributions per month
	Mensual   = "Mensual"   // one contribution per month
)

// FundSettings is the budget for Gastos del día a día: the default stored in the plantilla and the
// plan a month is created with. Aporte2 is only used when Frequency is Quincenal.
type FundSettings struct {
	Frequency string `json:"frequency"`
	Aporte1   int    `json:"aporte1"`
	Aporte2   int    `json:"aporte2"`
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
	// DebtID marks an entry that stands for a debt: it has no stored plantilla and is changed in the debt.
	DebtID int64 `json:"debtId,omitempty"`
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
	// SavingsGoal is the month's own savings goal (set from the plantilla when it is created).
	SavingsGoal int          `json:"savingsGoal"`
	Report      *CloseReport `json:"report,omitempty"`
}
