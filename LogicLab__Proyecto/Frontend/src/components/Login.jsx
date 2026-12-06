import { useState } from "react"
import axios from "axios"
import { useNavigate } from "react-router-dom"
import '../../Hojas_de_Estilo/Login.css';
import '../App.css';

const API = import.meta.env.VITE_API_URL ?? "http://localhost:5030"

// Inicio de sesión solo para el personal (meseros, cocina y administración).
// Los clientes ya no entran por aquí: escanean el código QR de su mesa,
// que los lleva directo a /vistacliente?mesa=<token>.
function Login({ setUsuario }) {
  const navigate = useNavigate()
  const [credentials, setCredentials] = useState({ user: "", pass: "" })

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const res = await axios.post(`${API}/api/usuarios/login`, {
        email: credentials.user,
        password: credentials.pass
      })

      const usuarioValido = res.data.usuario
      sessionStorage.setItem("usuario", JSON.stringify(usuarioValido))
      localStorage.setItem("idMesero", usuarioValido.id)
      setUsuario(usuarioValido)

      sessionStorage.setItem("token", res.data.token)
      axios.defaults.headers.common["Authorization"] = `Bearer ${res.data.token}`

      if (usuarioValido.rolId === 1) {
        navigate("/mesero")
      } else if (usuarioValido.rolId === 2) {
        navigate("/cocinero")
      } else if (usuarioValido.rolId === 3) {
        navigate("/admin")
      } else {
        alert("Rol no permitido")
      }
    } catch (error) {
      if (error.response?.status === 401) {
        alert("Email o contraseña incorrectos")
      } else if (error.response?.data?.message) {
        alert(error.response.data.message)
      } else {
        alert("Error al conectar con el servidor")
      }
    }
  }

  return (
    <div className='login-page-container'>
      <div className="login-orb login-orb-red" aria-hidden="true"></div>
      <div className="login-orb login-orb-green" aria-hidden="true"></div>
      <div className="login-orb login-orb-orange" aria-hidden="true"></div>
      <div className="login-orb login-orb-blue" aria-hidden="true"></div>

      <div className="login-content">
        <div className="login-hero">
          <span className="login-eyebrow">Menú digital · Restaurante</span>
          <h1 className="login-wordmark">MANGATA</h1>
        </div>

        <div className="login-forms-row">
          <form className='login-form-staff' onSubmit={handleSubmit}>
            <div className="login-card-icon login-card-icon-staff">
              <i className="bi bi-shop"></i>
            </div>
            <h2 className='login-title-staff'>Inicio de Sesión</h2>
            <p className="login-card-sub">Acceso para meseros, cocina y administración</p>

            <input
              type="text"
              placeholder="Nombre de usuario"
              value={credentials.user}
              onChange={(e) => setCredentials({ ...credentials, user: e.target.value })}
              className="login-input-staff"
            />

            <input
              type="password"
              placeholder="Contraseña"
              value={credentials.pass}
              onChange={(e) => setCredentials({ ...credentials, pass: e.target.value })}
              className="login-input-staff"
            />

            <button type="submit" className="login-button-staff">Ingresar</button>

            <p className="login-forgot-pass" onClick={() => navigate("/recuperar-password")}>
              ¿Olvidaste tu contraseña?
            </p>

            <p className="login-forgot-pass login-registro-link" onClick={() => navigate("/solicitar-registro")}>
              ¿Eres empleado nuevo? Solicita tu registro
            </p>
          </form>
        </div>

        <p className="login-card-sub" style={{ textAlign: "center", marginTop: "18px" }}>
          <i className="bi bi-qr-code-scan"></i> ¿Eres cliente? Escanea el código QR de tu mesa para ver el menú y ordenar.
        </p>

        <p className="login-footer">Restaurante Mangata</p>
      </div>
    </div>
  )
}

export default Login;