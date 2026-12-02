export function createDesktopTransport(native) {
  return {
    async request(path, { method = 'GET', body = '', headers = {} } = {}) {
      const result = await native.postMessage({
        operation: path.startsWith('/') ? 'service' : 'provider',
        path, method, body, headers, revision: headers['If-Match'] ?? null,
      });
      return new Response(result.body, {
        status: result.status, statusText: result.statusText || '',
        headers: result.etag ? { ETag: result.etag } : {},
      });
    },
    download(name, text) {
      return native.postMessage({ operation: 'export', name, text });
    },
    setTextScale(scale) {
      return native.postMessage({ operation: 'text-scale', scale });
    },
  };
}
