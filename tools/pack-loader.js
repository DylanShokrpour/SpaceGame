// Serve the original asset URLs from small packs on an ordinary static website.
(() => {
  const site = new URL('.', document.currentScript.src);
  const index = /* asset index */ {};
  const fetchFile = window.fetch.bind(window);
  const cached = new Map();
  const loading = new Map();

  async function readPack(name) {
    if (cached.has(name)) return cached.get(name);
    if (!loading.has(name)) {
      const job = fetchFile(new URL('packs/' + name, site)).then(async response => {
        if (!response.ok) throw Error('Could not load ' + name + ' (' + response.status + ')');
        const bytes = await response.blob();
        cached.set(name, bytes);
        if (cached.size > 4) cached.delete(cached.keys().next().value);
        return bytes;
      }).finally(() => loading.delete(name));
      loading.set(name, job);
    }
    return loading.get(name);
  }

  window.fetch = async function(input, options) {
    const url = new URL(input instanceof Request ? input.url : input, document.baseURI);
    const method = options?.method || (input instanceof Request ? input.method : 'GET');
    if (method !== 'GET' || !url.href.startsWith(site.href)) return fetchFile(input, options);
    const path = decodeURIComponent(url.pathname.slice(site.pathname.length));
    if (!Object.hasOwn(index, path)) return fetchFile(input, options);
    const [name, start, length] = index[path];
    const pack = await readPack(name);
    const member = pack.slice(start, start + length);
    const type = path.endsWith('.json') ? 'application/json' : 'model/gltf-binary';
    return new Response(member.stream().pipeThrough(new DecompressionStream('gzip')), {
      headers: {'Content-Type': type}
    });
  };
})();
