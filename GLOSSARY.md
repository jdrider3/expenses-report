# Finanzas

Monthly household income and expense tracking for a couple, replacing a spreadsheet. UI language is Spanish.

## Language

**Gastos del día a día**:
Day-to-day spending recorded with a date, concept and category, charged against the Fondo común. On a phone, where space is short, it is labelled "Día a día".
_Avoid_: Otros gastos, Diarios, gastos puntuales, gastos variables, variable expenses

**Plan Mensual**:
The section holding what every new month starts from: recurring ingresos and gastos fijos, the presupuesto for Gastos del día a día, and ahorro. Editing it never changes existing months.
_Avoid_: Recurrentes, Plantillas (in the UI)

**Plantilla**:
In code only: one recurring fixed expense or income source of the Plan Mensual, with its default amount and due day.
_Avoid_: Template, gasto recurrente (as a noun)

**Guía de primer uso**:
The tour that opens by itself for a person with an own Tablero that has no months yet: it leads through ingresos, gastos fijos, presupuesto and ahorro in Plan Mensual and then the first month. Skipping or finishing closes it for good for that account.
_Avoid_: Onboarding, tutorial

**Categoría**:
A free-text label grouping expenses (Vivienda, Salud, Comida); each one is shown with a color and icon derived from its name.
_Avoid_: Tipo, rubro

**Fondo común**:
The month's shared spending budget, funded by the two quincenal contributions; Gastos del día a día draw it down.
_Avoid_: Fondo (alone), common fund

**Tablero**:
A separate set of finances (Casa, Personal) with its own months, Plan Mensual and Deudas, shown with a name and an icon. It belongs to one user, who may share it with others to view or to edit.
_Avoid_: Grupo, board (in the UI)
