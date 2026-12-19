import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/api/api_client.dart';

class RaiseIssueScreen extends StatefulWidget {
  const RaiseIssueScreen({super.key, this.apiClient});

  final ApiClient? apiClient;

  @override
  State<RaiseIssueScreen> createState() => _RaiseIssueScreenState();
}

class _RaiseIssueScreenState extends State<RaiseIssueScreen> {
  final _studentIdCtrl = TextEditingController();
  final _categoryIdCtrl = TextEditingController();
  final _descriptionCtrl = TextEditingController();
  Uint8List? _compressedBytes;
  bool _submitting = false;
  String? _statusMessage;

  @override
  void dispose() {
    _studentIdCtrl.dispose();
    _categoryIdCtrl.dispose();
    _descriptionCtrl.dispose();
    super.dispose();
  }

  Future<void> _captureEvidence() async {
    final picker = ImagePicker();
    final photo = await picker.pickImage(source: ImageSource.camera);
    if (photo == null) return;
    final raw = await photo.readAsBytes();
    final compressed = await FlutterImageCompress.compressWithList(
      raw,
      minWidth: 1600,
      minHeight: 1600,
      quality: 85,
      keepExif: false,
    );
    if (!mounted) return;
    setState(() {
      _compressedBytes = Uint8List.fromList(compressed);
    });
  }

  Future<void> _submitIssue() async {
    final client = widget.apiClient;
    if (client == null) return;
    setState(() {
      _submitting = true;
      _statusMessage = null;
    });
    try {
      final issueRes = await client.dio.post<Map<String, dynamic>>(
        '/issues',
        data: {
          'studentId': _studentIdCtrl.text.trim(),
          'categoryId': _categoryIdCtrl.text.trim(),
          'description': _descriptionCtrl.text.trim(),
        },
      );
      final issueId = (issueRes.data?['data'] as Map<String, dynamic>?)?['id'] as String?;
      if (issueId != null && _compressedBytes != null) {
        final form = FormData.fromMap({
          'file': MultipartFile.fromBytes(_compressedBytes!, filename: 'evidence.jpg'),
        });
        await client.dio.post('/issues/$issueId/evidence', data: form);
      }
      if (!mounted) return;
      setState(() => _statusMessage = 'Issue submitted');
    } catch (_) {
      if (!mounted) return;
      setState(() => _statusMessage = 'Failed to submit issue');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Raise issue')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _studentIdCtrl,
              decoration: const InputDecoration(labelText: 'Student ID'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _categoryIdCtrl,
              decoration: const InputDecoration(labelText: 'Category ID'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _descriptionCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Description'),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _captureEvidence,
              icon: const Icon(Icons.camera_alt),
              label: const Text('Add photo evidence'),
            ),
            const SizedBox(height: 12),
            if (_compressedBytes != null)
              Text('Evidence ready (${_compressedBytes!.length} bytes, EXIF stripped)'),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _submitting ? null : _submitIssue,
              child: Text(_submitting ? 'Submitting...' : 'Submit issue'),
            ),
            if (_statusMessage != null) ...[
              const SizedBox(height: 8),
              Text(_statusMessage!),
            ],
          ],
        ),
      ),
    );
  }
}
