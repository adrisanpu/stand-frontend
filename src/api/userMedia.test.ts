// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { resolveLogoDisplayUrl, saveAppearance, uploadLogo, type UserMediaResponse } from './userMedia'

vi.mock('./api', () => ({
  api: { post: vi.fn(), put: vi.fn() },
}))

describe('user media uploads', () => {
  it('uses the new theme-aware Stand assets instead of legacy remote defaults', () => {
    const legacyDefault = {
      id: 'platform', kind: 'logo' as const, name: 'Stand', fileName: 'old.png',
      contentType: 'image/png', sizeBytes: 100, key: 'platform/old', url: '/old-stand.png',
    }
    const media: UserMediaResponse = {
      ok: true,
      logo: {
        items: [], selectedId: null, selected: null,
        defaults: { dark: legacyDefault, light: legacyDefault },
      },
    }
    expect(resolveLogoDisplayUrl(media, true)).toBe('/images/stand-logo-light.png')
    expect(resolveLogoDisplayUrl(media, false)).toBe('/images/stand-logo-dark.png')
  })

  it('preserves the user-selected logo when migrating the platform identity', () => {
    const selected = {
      id: 'custom', kind: 'logo' as const, name: 'Client', fileName: 'client.png',
      contentType: 'image/png', sizeBytes: 100, key: 'users/client', url: '/client.png',
    }
    const media: UserMediaResponse = {
      ok: true,
      logo: { items: [selected], selectedId: selected.id, selected },
    }
    expect(resolveLogoDisplayUrl(media, true)).toBe('/client.png')
    expect(resolveLogoDisplayUrl(media, false)).toBe('/client.png')
    media.logo.selected = null
    expect(resolveLogoDisplayUrl(media, true)).toBe('/client.png')
    expect(resolveLogoDisplayUrl(media, false)).toBe('/client.png')
  })

  afterEach(() => {
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })

  it('persists the appearance through the authenticated media API and propagates failures', async () => {
    const appearance = { colors: { primary: '#ff0000', accent: '#00ff00' }, themeMode: 'light' as const }
    vi.mocked(api.put).mockResolvedValueOnce({ ok: true })
    await saveAppearance(appearance)
    expect(api.put).toHaveBeenCalledWith('/v1/user/media', { kind: 'appearance', appearance })
    vi.mocked(api.put).mockRejectedValueOnce(new Error('No se pudo guardar'))
    await expect(saveAppearance(appearance)).rejects.toThrow('No se pudo guardar')
  })

  it('uploads a logo with the presigned POST contract before registering and selecting it', async () => {
    const file = new File(['media'], 'logo.png', { type: 'image/png' })
    const meta = {
      id: 'media-id', kind: 'logo', key: 'users/user/media', name: 'media',
      fileName: file.name, contentType: file.type, sizeBytes: file.size,
    }
    vi.mocked(api.post).mockResolvedValueOnce({
      ok: true,
      uploadUrls: [{ id: meta.id, url: 'https://storage.example/upload', fields: { key: 'signed-key' }, meta }],
    }).mockResolvedValueOnce({ ok: true })
    const fetch = vi.fn().mockImplementation(async () => {
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.put).not.toHaveBeenCalled()
      return { ok: true }
    })
    vi.stubGlobal('fetch', fetch)

    await uploadLogo(file)

    expect(api.post).toHaveBeenNthCalledWith(1, '/v1/user/media?action=upload-url', {
      files: [{
        kind: 'logo', fileName: file.name, contentType: file.type, sizeBytes: file.size,
        name: undefined,
      }],
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe('https://storage.example/upload')
    expect(options.method).toBe('POST')
    expect(options.body.get('key')).toBe('signed-key')
    expect(options.body.get('file')).toBe(file)
    expect(api.post).toHaveBeenNthCalledWith(2, '/v1/user/media', { items: [meta] })
    expect(api.put).toHaveBeenCalledWith('/v1/user/media', { kind: 'logo', mediaId: meta.id })
  })

  it('does not register or select a logo when storage rejects the upload', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      ok: true,
      uploadUrls: [{ id: 'media-id', url: 'https://storage.example/upload', fields: { key: 'signed-key' }, meta: {} }],
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))

    await expect(uploadLogo(new File(['logo'], 'logo.png', { type: 'image/png' })))
      .rejects.toThrow('Upload failed (403)')
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.put).not.toHaveBeenCalled()
  })
})
