import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import App from './App.tsx'
import { AuthProvider } from './context/AuthContext.tsx'
import './index.css'
import Home from './pages/Home.tsx'
import NotFound from './pages/NotFound.tsx'
import Result from './pages/Result.tsx'
import Tiers from './pages/Tiers.tsx'
import WallOfShame from './pages/WallOfShame.tsx'

const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: 'result/:platform/:username', element: <Result /> },
      { path: 'wall', element: <WallOfShame /> },
      { path: 'tiers', element: <Tiers /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
)
