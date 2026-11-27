import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import './index.css'
import AppBar from './components/AppBar'
import MonthsPage from './pages/MonthsPage'
import MonthPage from './pages/MonthPage'
import TemplatesPage from './pages/TemplatesPage'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Missing #root element in index.html')

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <AppBar />
      <Routes>
        <Route path="/" element={<MonthsPage />} />
        <Route path="/meses/:id" element={<MonthPage />} />
        <Route path="/plantillas" element={<TemplatesPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
