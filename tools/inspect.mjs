import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(process.argv[2]);
for (const n of doc.getRoot().listNodes())
  for (const p of n.getMesh()?.listPrimitives() ?? []) {
    const m = p.getMaterial();
    console.log(n.getName(), '|', m?.getName(), '|', (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3,
      'tris |', m?.getAlphaMode(), m?.getBaseColorFactor()[3], m?.getDoubleSided() ? 'double-sided' : '');
  }
