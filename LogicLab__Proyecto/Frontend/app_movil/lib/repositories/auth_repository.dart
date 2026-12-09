import 'dart:convert';
import '../models/tipo_documento_model.dart';
import 'package:http/http.dart' as http;

import '../models/usuario_model.dart';
import '../servidor.dart';

// ── IMPORTANTE ────────────────────────────────────────────────────────────
// URL base del backend. Ya no es fija: la decide Servidor (lib/servidor.dart),
// que usa el servidor principal (AWS) y pasa solo al de respaldo (Azure)
// si el principal no responde. Las direcciones se fijan al compilar:
//
//   --dart-define=API_URL=http://44.217.81.12
//   --dart-define=API_URL_RESPALDO=http://158.23.60.61
//
// Para probar en local siguen sirviendo las mismas direcciones de antes en
// API_URL (emulador de Android: http://10.0.2.2:5030; celular físico:
// http://TU_IP_LOCAL:5030, nunca "localhost").
String get baseUrl => Servidor.actual;

// ── IMPORTANTE (HU15 — QR de mesas) ─────────────────────────────────────
// URL del FRONTEND WEB (Vite), no del backend — es lo que va codificado
// dentro del QR que el cliente escanea con su celular. El puerto por
// defecto de Vite es el 5173.
//
// Igual que con baseUrl: en el celular del admin generando el QR no
// importa tanto (ese solo genera/regenera), pero el celular del CLIENTE
// que va a escanear el QR impreso sí necesita que esto sea una dirección
// a la que su celular pueda llegar — la IP local de tu PC en la red del
// restaurante, nunca "localhost".
const String webBaseUrl = String.fromEnvironment(
  'WEB_URL',
  defaultValue: 'http://localhost:5173',
);

class AuthException implements Exception {
  final String message;
  AuthException(this.message);

  // Sin esto, mostrar el error en pantalla (e.toString()) imprime
  // "Instance of 'AuthException'" en vez del mensaje real.
  @override
  String toString() => message;
}

class AuthRepository {
  // Devuelve el Usuario y el token si el login es correcto.
  // Lanza AuthException con el mensaje del backend si falla.
  Future<(Usuario, String)> login(
    String email,
    String password, {
    bool reintento = false,
  }) async {
    final url = Uri.parse("$baseUrl/api/usuarios/login");

    late http.Response response;
    try {
      response = await http
          .post(
            url,
            headers: {"Content-Type": "application/json"},
            body: jsonEncode({"email": email, "password": password}),
          )
          .timeout(const Duration(seconds: 10));
    } catch (e) {
      // Error de red (servidor caído, sin internet, etc.). Antes de rendirse
      // se revisa si el otro servidor responde; si la app cambió de
      // servidor, se intenta el login una vez más.
      if (!reintento && await Servidor.elegir()) {
        return login(email, password, reintento: true);
      }
      throw AuthException(
        "No se pudo conectar con el servidor. Verifica tu conexión.",
      );
    }

    final data = jsonDecode(response.body);

    if (response.statusCode != 200) {
      // El backend manda el mensaje de error en "message"
      throw AuthException(data['message'] ?? "Error al iniciar sesión");
    }

    final usuario = Usuario.fromJson(data['usuario']);
    final token = data['token'] as String;

    return (usuario, token);
  }

  // ── Recuperación de contraseña ──────────────────────────────────────────
  // Paso 1: el backend genera un código de 6 dígitos y lo envía al correo.
  // Devuelve el mensaje del backend para mostrarlo en pantalla.
  Future<String> solicitarCodigo(String email) =>
      _postMensaje("/api/usuarios/solicitar-codigo", {"email": email});

  // Paso 2: valida el código y cambia la contraseña.
  Future<String> restablecerPassword(
    String email,
    String codigo,
    String nuevaPassword,
  ) => _postMensaje("/api/usuarios/restablecer-password", {
    "email": email,
    "codigo": codigo,
    "nuevaPassword": nuevaPassword,
  });

  // ── Solicitud de registro de empleados nuevos (pública) ─────────────────
  // Tipos de documento activos para el formulario.
  Future<List<TipoDocumento>> obtenerTiposDocumento() async {
    late http.Response response;
    try {
      response = await http.get(Uri.parse("$baseUrl/api/tipos-documento"));
    } catch (e) {
      throw AuthException(
        "No se pudo conectar con el servidor. Verifica tu conexión.",
      );
    }
    if (response.statusCode != 200) {
      throw AuthException("No se pudieron cargar los tipos de documento.");
    }
    final decoded = jsonDecode(response.body);
    if (decoded is! List) return [];
    return decoded.map((t) => TipoDocumento.fromJson(t)).toList();
  }

  // Envía la solicitud; queda pendiente hasta que el admin la apruebe.
  Future<String> solicitarRegistro({
    required String nombre,
    required String apellido,
    required String email,
    required int tipoDocId,
    required String numeroDocumento,
    required int rolId,
    required String password,
  }) => _postMensaje("/api/usuarios/solicitud-registro", {
    "nombre": nombre,
    "apellido": apellido,
    "email": email,
    "tipoDocId": tipoDocId,
    "numeroDocumento": numeroDocumento,
    "rolId": rolId,
    "password": password,
  });

  // POST sin token (el usuario aún no puede iniciar sesión). Devuelve el
  // "message" del backend o lanza AuthException si algo falla.
  Future<String> _postMensaje(String ruta, Map<String, dynamic> body) async {
    late http.Response response;
    try {
      response = await http.post(
        Uri.parse("$baseUrl$ruta"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode(body),
      );
    } catch (e) {
      throw AuthException(
        "No se pudo conectar con el servidor. Verifica tu conexión.",
      );
    }

    late final Map<String, dynamic> data;
    try {
      data = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (e) {
      // Pasa cuando el backend no tiene la ruta (no se reinició tras el cambio).
      throw AuthException(
        "Respuesta inesperada del servidor. ¿Reiniciaste el backend?",
      );
    }

    final mensaje = data['message'] as String? ?? "Ocurrió un error";
    // 200 (recuperación) o 201 (solicitud de registro) son éxito.
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AuthException(mensaje);
    }
    return mensaje;
  }
}
