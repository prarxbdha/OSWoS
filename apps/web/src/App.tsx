import { Outlet } from 'react-router'
import Footer from './components/Footer'
import Navbar from './components/Navbar'

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
