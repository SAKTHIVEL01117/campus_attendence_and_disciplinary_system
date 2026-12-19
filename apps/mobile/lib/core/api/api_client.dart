import 'package:dio/dio.dart';
import '../auth/token_storage.dart';

bool isAppVersionSupported(String current, String minRequired) {
  List<int> parseSemver(String v) => v
      .split('+')
      .first
      .split('-')
      .first
      .split('.')
      .map((p) => int.tryParse(p) ?? 0)
      .toList();

  final curParts = parseSemver(current);
  final minParts = parseSemver(minRequired);
  final len = curParts.length > minParts.length ? curParts.length : minParts.length;
  for (var i = 0; i < len; i++) {
    final c = i < curParts.length ? curParts[i] : 0;
    final m = i < minParts.length ? minParts[i] : 0;
    if (c > m) return true;
    if (c < m) return false;
  }
  return true;
}

class ApiClient {
  ApiClient(this._storage, {String baseUrl = 'http://10.0.2.2:8787/api/v1'})
      : dio = Dio(BaseOptions(baseUrl: baseUrl)) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _storage.readToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
      ),
    );
  }

  final TokenStorage _storage;
  final Dio dio;

  /// Checks minimum supported app version; fails open when offline so cached attendance still works.
  Future<bool> checkMinAppVersion(String currentVersion) async {
    try {
      final res = await dio.get<Map<String, dynamic>>('/health');
      final minVersion = res.data?['minAppVersion'] as String? ?? '1.0.0';
      return isAppVersionSupported(currentVersion, minVersion);
    } on DioException {
      return true;
    }
  }
}
