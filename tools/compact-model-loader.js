// Compact website export. The game keeps its original model URLs and relative paths.
// Read one compressed model on demand, then stream its original bytes to the GLB loader.
(() => {
  const site = new URL('.', document.currentScript.src);
  const aliases = /* alias table */ {};
  const fetchFile = window.fetch.bind(window);
  window.fetch = function(input, options) {
    const address = input instanceof Request ? input.url : String(input);
    const url = new URL(address, document.baseURI);
    const method = options?.method || (input instanceof Request ? input.method : 'GET');
    if (method !== 'GET' || !url.href.startsWith(site.href) || !/\.(glb|json)$/.test(url.pathname)) {
      return fetchFile(input, options);
    }
    const request = new Request(input, options);
    const type = url.pathname.endsWith('.json') ? 'application/json' : 'model/gltf-binary';
    const relative = decodeURIComponent(url.pathname.slice(site.pathname.length));
    if (Object.hasOwn(aliases, relative)) url.pathname = new URL(aliases[relative], site).pathname;
    url.pathname += '.bin';
    return fetchFile(new Request(url, request)).then(response => {
      if (!response.ok) return response;
      const bytes = response.body.pipeThrough(new DecompressionStream('gzip'));
      return new Response(bytes, {headers: {'Content-Type': type}});
    });
  };
})();
