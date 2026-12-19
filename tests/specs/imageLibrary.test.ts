import {
  brokenCidMappings,
  cidsForImage,
  indexImages,
  inlineParts,
  isImageFile,
  markImages,
  missingCids,
  parseCidMap,
  previewImages,
  serializeCidMap,
  unmarkImages,
  type LibImage,
} from '../../src/htmlTools/imageLibrary';
import { buildStudioTree } from '../../src/htmlTools/studioTree';

const img = (name: string, source: LibImage['source'] = 'added', body = name): LibImage => ({ name, type: '', blob: new Blob([body]), source });

describe('image library', () => {
  const lib = indexImages([img('logo.png'), img('Banner.JPG'), img('pie.jpg'), img('pie.png')], [img('logo.png', 'folder', 'other'), img('social/facebook.png', 'folder')]);

  test('a cid or a path finds its image by name or stem, any case; added before folder; .png before .jpg', () => {
    expect(lib.find('logo')?.source).toBe('added');
    expect(lib.find('LOGO')?.name).toBe('logo.png');
    expect(lib.find('logo.PNG')?.name).toBe('logo.png');
    expect(lib.find('cid:banner')?.name).toBe('Banner.JPG');
    expect(lib.find('banner@nest.org.uk')?.name).toBe('Banner.JPG');
    expect(lib.find('images/logo.png?v=2')?.name).toBe('logo.png');
    expect(lib.find('pie')?.name).toBe('pie.png');
    expect(lib.find('nothing')).toBeNull();
    expect(isImageFile({ name: 'a.webp' })).toBe(true);
    expect(isImageFile({ name: 'a.html' })).toBe(false);
  });

  const html = [
    '<img src="cid:logo" width="120">',
    '<img src=\'cid:Banner\'>',
    '<td background="img/pie.jpg" style="background:url(cid:logo)">',
    '<img src="cid:gone"><img src="https://x.test/logo.png"><img src="cid:$icon"><img src="${base}/logo.png">',
  ].join('');

  test('the preview draws library images from their URLs; the rest stays', () => {
    const out = previewImages(html, lib, (i) => `blob:${i.name}`);
    expect(out).toContain('<img src="blob:logo.png" width="120">');
    expect(out).toContain("<img src='blob:Banner.JPG'>");
    expect(out).toContain('background="blob:pie.jpg"');
    expect(out).toContain('url(blob:logo.png)');
    expect(out).toContain('src="cid:gone"');
    expect(out).toContain('src="https://x.test/logo.png"');
    expect(out).toContain('src="cid:$icon"');
    expect(out).toContain('src="${base}/logo.png"');
  });

  test('a message keeps the template’s cid (a path becomes cid:<file>); one part per cid', async () => {
    const { html: marked, used } = markImages(html, lib);
    const out = unmarkImages(marked);
    expect(out).toContain('<img src="cid:logo" width="120">');
    expect(out).toContain('background="cid:pie.jpg"');
    expect(out).toContain('url(cid:logo)');
    expect(Array.from(used.keys())).toEqual(['logo', 'Banner', 'pie.jpg']);
    const parts = await inlineParts(used);
    expect(parts[0]).toEqual({ cid: 'logo', filename: 'logo.png', contentType: 'image/png', data: btoa('logo.png') });
    expect(parts[1].contentType).toBe('image/jpeg');
  });

  test('missing: cid names with no image (template code left out)', () => {
    expect(missingCids(html, lib)).toEqual(['gone']);
    expect(missingCids('<img src="cid:a"><img src="cid:A">', indexImages([], []))).toEqual(['A']);
  });

  test('the tree lists the library last, as "Image library/"', () => {
    const t = buildStudioTree([{ id: 'a', name: 'a.html', dir: '', kind: 'upload' }], () => null, false, { names: ['logo.png', 'Banner.JPG'], show: false });
    expect(t.paths).toEqual(['a.html', 'Image library/', 'Image library/Banner.JPG', 'Image library/logo.png']);
    expect(t.imagesPath).toBe('Image library/');
    expect(t.imagePaths.get('banner.jpg')).toBe('Image library/Banner.JPG');
    expect(buildStudioTree([], () => null, false, { names: [], show: true }).paths).toEqual(['Image library/']);
    expect(buildStudioTree([], () => null, false).paths).toEqual([]);
  });

  test('CID map resolves mismatched image IDs to filenames/paths in preview, messages, and missing check', async () => {
    const folderImgs: LibImage[] = [
      { ...img('company-logo-2026.png', 'folder', 'logo-bytes'), path: 'images/company-logo-2026.png' },
      { ...img('nest-footer.png', 'folder', 'footer-bytes'), path: 'images/icons/nest-footer.png' },
    ];
    const cidMap = { headerLogo: 'company-logo-2026.png', 'cid:footer_icon': 'icons/nest-footer.png', brokenId: 'does-not-exist.png' };
    const parsed = parseCidMap(serializeCidMap(cidMap));
    expect(parsed.error).toBe('');
    expect(parsed.map).toEqual({
      brokenId: 'does-not-exist.png',
      footer_icon: 'icons/nest-footer.png',
      headerLogo: 'company-logo-2026.png',
    });

    const mappedLib = indexImages([], folderImgs, parsed.map);
    const tpl = '<img src="cid:headerLogo"><img src="cid:FOOTER_ICON"><img src="cid:unmapped">';
    expect(missingCids(tpl, mappedLib)).toEqual(['unmapped']);
    expect(previewImages(tpl, mappedLib, (i) => `blob:${i.name}`)).toBe(
      '<img src="blob:company-logo-2026.png"><img src="blob:nest-footer.png"><img src="cid:unmapped">',
    );
    const { html: marked, used } = markImages(tpl, mappedLib);
    expect(unmarkImages(marked)).toContain('src="cid:headerLogo"');
    expect(unmarkImages(marked)).toContain('src="cid:FOOTER_ICON"');
    const parts = await inlineParts(used);
    expect(parts.map((p) => [p.cid, p.filename])).toEqual([
      ['headerLogo', 'company-logo-2026.png'],
      ['FOOTER_ICON', 'nest-footer.png'],
    ]);
    expect(cidsForImage(folderImgs[0], parsed.map, mappedLib)).toEqual(['headerLogo']);
    expect(brokenCidMappings(parsed.map, mappedLib)).toEqual([{ cid: 'brokenId', target: 'does-not-exist.png' }]);
  });
});
