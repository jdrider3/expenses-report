# Finanzas

Control de gastos e ingresos mensual (reemplaza el Excel `2026_Cuenta_Pagos_Cobros`).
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

## Plantillas iniciales
Con una base nueva se cargan ejemplos genéricos. Para usar las tuyas, crea `backend/data/seed.json`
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
- La primera vez se cargan plantillas de gastos fijos e ingresos (editables en **Plantillas**).
- **Crear mes** copia las plantillas activas; opcionalmente copia los montos del mes anterior.
- Saldo del mes = ingresos esperados − gastos fijos − otros gastos (lo realmente gastado). Los aportes al fondo común son
  solo informativos: fijan el presupuesto de Otros gastos (con alertas de color según lo que queda) pero no entran al saldo.
