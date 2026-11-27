import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import MonthsPage from './pages/MonthsPage'
import MonthPage from './pages/MonthPage'
import TemplatesPage from './pages/TemplatesPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <nav>
        <Link to="/">Meses</Link> | <Link to="/plantillas">Plantillas</Link>
      </nav>
      <hr />
      <Routes>
        <Route path="/" element={<MonthsPage />} />
        <Route path="/meses/:id" element={<MonthPage />} />
        <Route path="/plantillas" element={<TemplatesPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
