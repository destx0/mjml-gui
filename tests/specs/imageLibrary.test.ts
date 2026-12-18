import { indexImages, inlineParts, isImageFile, markImages, missingCids, previewImages, unmarkImages, type LibImage } from '../../src/htmlTools/imageLibrary';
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
});
