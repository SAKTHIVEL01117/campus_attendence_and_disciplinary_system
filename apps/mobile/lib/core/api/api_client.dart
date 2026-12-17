import 'package:dio/dio.dart';
import '../auth/token_storage.dart';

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
}
