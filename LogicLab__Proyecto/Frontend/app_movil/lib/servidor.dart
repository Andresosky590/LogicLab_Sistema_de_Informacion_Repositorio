import 'dart:async';

import 'package:http/http.dart' as http;

// ── Servidor activo (principal en AWS / respaldo en Azure) ───────────────
// La app conoce dos direcciones del backend, que se fijan al compilar:
//
//   --dart-define=API_URL=http://44.217.81.12            (principal, AWS)
//   --dart-define=API_URL_RESPALDO=http://158.23.60.61   (respaldo, Azure)
//
// Al abrir la app se revisa cuál responde. Si el principal no contesta,
// la app pasa sola al de respaldo; mientras esté en el respaldo, cada
// 30 segundos vuelve a probar el principal y regresa a él apenas responda.
// Si no se define API_URL_RESPALDO, la app trabaja solo con el principal,
// como antes.
class Servidor {
  Servidor._();

  static const String principal = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://localhost:5030',
  );

  static const String respaldo = String.fromEnvironment(
    'API_URL_RESPALDO',
    defaultValue: '',
  );

  // Ruta pública y liviana para saber si el backend (y su base de datos)
  // está respondiendo. No necesita token.
  static const String _rutaPrueba = '/api/tipos-documento';

  static const Duration _tiempoEspera = Duration(seconds: 5);
  static const Duration _intervaloRevision = Duration(seconds: 30);

  static String _actual = principal;
  static Timer? _monitoreo;
  static bool _revisando = false;

  // Dirección que usan todos los repositorios en este momento.
  static String get actual => _actual;

  static bool get usandoRespaldo => respaldo.isNotEmpty && _actual == respaldo;

  // Hace una petición de prueba; true si el servidor contestó 200.
  static Future<bool> _responde(String url) async {
    try {
      final response = await http
          .get(Uri.parse('$url$_rutaPrueba'))
          .timeout(_tiempoEspera);
      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  // Elige el servidor: primero el principal y, si no responde, el respaldo.
  // Devuelve true si el servidor activo cambió.
  static Future<bool> elegir() async {
    if (_revisando) return false;
    _revisando = true;
    try {
      final anterior = _actual;
      if (await _responde(principal)) {
        _actual = principal;
      } else if (respaldo.isNotEmpty && await _responde(respaldo)) {
        _actual = respaldo;
      }
      // Si ninguno responde se deja el que estaba; las pantallas
      // mostrarán su mensaje normal de "no se pudo conectar".
      return _actual != anterior;
    } finally {
      _revisando = false;
    }
  }

  // Revisión periódica mientras la app está abierta.
  static void iniciarMonitoreo() {
    if (respaldo.isEmpty || _monitoreo != null) return;
    _monitoreo = Timer.periodic(_intervaloRevision, (_) => elegir());
  }
}
