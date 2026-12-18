<img src="docs/logo.svg" alt="Mis Finanzas App" width="300">

# Mis Finanzas App

Control de gastos e ingresos mensual.
Go + SQLite (backend) y React + TypeScript + Vite (frontend). UI en español, sin login (solo localhost).

## Ejecutar

Backend (http://127.0.0.1:8080, DB en `backend/data/finanzas.db`):

```powershell
cd backend
go run ./cmd/server
```

Frontend (http://localhost:5173, proxy de `/api` al backend):

```powershell
cd frontend
npm install
npm run dev
```

## Plan Mensual inicial
Con una base nueva, la cuenta dueña recibe ejemplos genéricos. Para usar las tuyas, crea `backend/data/seed.json`
(ignorado por Git) antes del primer arranque:

```json
{
  "fixed": [{ "category": "Vivienda", "concept": "Arriendo", "dueDay": 5, "amount": 0 }],
  "incomes": [{ "source": "Salario", "amount": 0 }]
}
```

La API solo acepta peticiones desde localhost y el frontend en los puertos 5173 o 4173.

## Pruebas

```powershell
cd backend
go test ./...
```

## Notas
- Las cuentas nuevas empiezan con un tablero vacío: una guía de primer uso lleva a la persona por **Plan Mensual** (ingresos, gastos fijos, presupuesto y ahorro) y le hace crear su primer mes. Se puede saltar y volver a abrir con «Ver guía de nuevo».
- **Crear mes** copia lo que está activo en el Plan Mensual; opcionalmente copia los montos del mes anterior.
- **Deudas**: cada cuota pendiente aparece sola como gasto fijo, en el Plan Mensual y en cada mes desde el actual. Marcarla
  como pagada en el mes es lo mismo que «Registrar pago» en la deuda, y se cambia solo desde Deudas. Si ya la habías
  anotado a mano, bórrala para no contarla dos veces.
- Saldo del mes = ingresos esperados − gastos fijos − gastos del día a día (lo realmente gastado). Los aportes al fondo común son
  solo informativos: fijan el presupuesto de Gastos del día a día (con alertas de color según lo que queda) pero no entran al saldo.
- **Ahorro**: cada mes tiene un ahorro inicial (se propone desde **Plan Mensual**, donde también está la meta; se puede ajustar
  solo al crear el mes). El ahorro no forma parte del saldo.
- **Cerrar mes**: no se puede mientras haya gastos fijos pendientes. Muestra el reporte y pide a dónde va el saldo final:
  a Ahorro (solo si es positivo) o al saldo del mes siguiente (aparece como el ingreso «Saldo del mes anterior»). Un mes
  cerrado queda en modo lectura; **Reabrir mes** lo deshace mientras el ingreso trasladado siga igual y el mes siguiente
  esté abierto.
