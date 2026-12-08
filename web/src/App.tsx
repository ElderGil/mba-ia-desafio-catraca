import { BrowserRouter, Link, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <nav className="nav">
      <div className="nav-links">
        <Link className="nav-brand" to="/">
          Catraca
        </Link>
        <Link to="/">Vitrine</Link>
        {user?.role === 'organizer' && <Link to="/organizer">Área do Organizador</Link>}
      </div>
      <div className="nav-links">
        {user ? (
          <>
            <span>
              {user.name} ({user.role === 'organizer' ? 'Organizador' : 'Participante'})
            </span>
            <button className="btn btn-secondary" type="button" onClick={handleLogout}>
              Sair
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Entrar</Link>
            <Link to="/cadastro">Criar conta</Link>
          </>
        )}
      </div>
    </nav>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Navbar />
        <main className="container">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/cadastro" element={<RegisterPage />} />
          </Routes>
        </main>
      </BrowserRouter>
    </AuthProvider>
  );
}
