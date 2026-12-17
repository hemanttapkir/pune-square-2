'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

/* ---------- Types ---------- */
type Unit = { unit_type: string; carpet_area: string; price: string };
type FloorPlan = { title: string; url: string; file: File | null };

const EMPTY_FORM = {
  title: '',
  slug: '',
  project_type: 'apartment',
  listing_type: 'sale',
  status: 'active',
  is_featured: false,
  address: '',
  locality: '',
  city: 'Pune',
  state: 'Maharashtra',
  zip_code: '',
  corridor: '',
  rera_id: '',
  project_area: '',
  total_towers: '',
  total_units: '',
  construction_status: 'under_construction',
  possession_status: '',
  possession_date: '',
  property_type: '',
  overview_summary: '',
  description: '',
  reels: '',
  min_price: '',
  max_price: '',
};
type FormState = typeof EMPTY_FORM;

/* ---------- Helpers ---------- */
const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');

// "65L" -> 6500000, "1.2Cr" -> 12000000, "₹85,00,000" -> 8500000
const parsePrice = (v: string): number | null => {
  const m = v.toLowerCase().replace(/[₹,\s]/g, '').match(/^(\d+(?:\.\d+)?)(cr|crore|crores|l|lac|lacs|lakh|lakhs|k)?/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2];
  if (!u) return n;
  if (u.startsWith('c')) return n * 1e7;
  if (u.startsWith('l')) return n * 1e5;
  if (u === 'k') return n * 1e3;
  return n;
};

const formatINR = (n: number | null) => {
  if (n === null || Number.isNaN(n)) return '—';
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(2)} L`;
  return `₹${n.toLocaleString('en-IN')}`;
};

const toNumOrNull = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

const ext = (file: File) =>
  (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';

async function uploadTo(bucketPath: string, file: File) {
  const { error } = await supabase.storage
    .from('property-images')
    .upload(bucketPath, file, { cacheControl: '3600', upsert: true });
  if (error) throw new Error(`Upload failed for "${file.name}": ${error.message}`);
  return supabase.storage.from('property-images').getPublicUrl(bucketPath).data.publicUrl;
}

/* ---------- Page ---------- */
export default function AddProjectPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [units, setUnits] = useState<Unit[]>([{ unit_type: '2 BHK', carpet_area: '', price: '' }]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [amenityDraft, setAmenityDraft] = useState('');
  const [gallery, setGallery] = useState<File[]>([]);
  const [floorPlans, setFloorPlans] = useState<FloorPlan[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const onField =
    (key: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      set(key, e.target.value as never);

  const galleryUrls = useMemo(() => gallery.map((f) => URL.createObjectURL(f)), [gallery]);
  useEffect(() => () => galleryUrls.forEach((u) => URL.revokeObjectURL(u)), [galleryUrls]);

  /* Derived values */
  const slug = slugify(form.slug || form.title);

  const parsedPrices = units.map((u) => parsePrice(u.price)).filter((n): n is number => n !== null);
  const autoMin = parsedPrices.length ? Math.min(...parsedPrices) : null;
  const autoMax = parsedPrices.length ? Math.max(...parsedPrices) : null;
  const minPrice = form.min_price !== '' ? toNumOrNull(form.min_price) : autoMin;
  const maxPrice = form.max_price !== '' ? toNumOrNull(form.max_price) : autoMax;
  const unparsedRows = units.filter((u) => u.price.trim() && parsePrice(u.price) === null).length;

  /* Units */
  const updateUnit = (i: number, field: keyof Unit, value: string) =>
    setUnits((list) => list.map((u, idx) => (idx === i ? { ...u, [field]: value } : u)));

  /* Amenities */
  const addAmenities = (raw: string) => {
    const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!items.length) return;
    setAmenities((prev) => [...prev, ...items.filter((x) => !prev.some((p) => p.toLowerCase() === x.toLowerCase()))]);
    setAmenityDraft('');
  };

  /* Gallery */
  const onPickImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setGallery((g) => [...g, ...files]);
    e.target.value = '';
  };
  const makeCover = (i: number) =>
    setGallery((g) => [g[i], ...g.filter((_, idx) => idx !== i)]);

  /* Import from Supabase JSON */
  const applyImport = () => {
    try {
      let data = JSON.parse(importText);
      if (Array.isArray(data)) data = data[0];
      if (!data || typeof data !== 'object') throw new Error('Expected a JSON object');

      const next: FormState = { ...EMPTY_FORM };
      (Object.keys(EMPTY_FORM) as (keyof FormState)[]).forEach((k) => {
        if (data[k] === undefined || data[k] === null) return;
        if (k === 'is_featured') next.is_featured = Boolean(data[k]);
        else (next as any)[k] = String(data[k]);
      });
      if (data.possession_date) next.possession_date = String(data.possession_date).slice(0, 10);
      setForm(next);

      if (Array.isArray(data.amenities)) setAmenities(data.amenities.map(String));
      if (Array.isArray(data.unit_pricing) && data.unit_pricing.length) {
        setUnits(
          data.unit_pricing.map((u: any) => ({
            unit_type: String(u.unit_type ?? ''),
            carpet_area: String(u.carpet_area ?? ''),
            price: String(u.price ?? ''),
          }))
        );
      }
      if (Array.isArray(data.floor_plans)) {
        setFloorPlans(
          data.floor_plans.map((p: any) => ({
            title: String(p.title ?? p.name ?? p.label ?? ''),
            url: String(p.image_url ?? p.url ?? p.image ?? ''),
            file: null,
          }))
        );
      }
      setImportOpen(false);
      setImportText('');
      setMessage({ type: 'info', text: 'Data imported. Review the fields, add images, then save.' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setMessage({ type: 'error', text: `Could not read that JSON: ${err.message}` });
    }
  };

  /* Submit */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    if (!slug) return setMessage({ type: 'error', text: 'Add a project title so a URL slug can be created.' });
    if (unparsedRows)
      return setMessage({ type: 'error', text: 'Some unit prices could not be read. Use formats like 65L or 1.2Cr.' });

    setSaving(true);
    const uploadedPaths: string[] = [];

    try {
      const id = crypto.randomUUID();
      const stamp = Date.now();

      // 1. Upload gallery images first (so the property row is written once, complete)
      const galleryUrls: string[] = [];
      for (let i = 0; i < gallery.length; i++) {
        const path = `${id}/${stamp}_${i}.${ext(gallery[i])}`;
        galleryUrls.push(await uploadTo(path, gallery[i]));
        uploadedPaths.push(path);
      }

      // 2. Upload floor plan images
      const floorPlanJson: { title: string; image_url: string }[] = [];
      for (let i = 0; i < floorPlans.length; i++) {
        const fp = floorPlans[i];
        let url = fp.url;
        if (fp.file) {
          const path = `${id}/floorplans/${stamp}_${i}.${ext(fp.file)}`;
          url = await uploadTo(path, fp.file);
          uploadedPaths.push(path);
        }
        if (url || fp.title) floorPlanJson.push({ title: fp.title, image_url: url });
      }

      const { data: userData } = await supabase.auth.getUser();

      const unitTypesSummary = units.map((u) => u.unit_type.trim()).filter(Boolean).join(', ');

      const row = {
        id,
        owner_id: userData?.user?.id ?? null,
        title: form.title.trim(),
        description: form.description.trim() || null,
        overview_summary: form.overview_summary.trim() || null,
        project_type: form.project_type || null,
        listing_type: form.listing_type || null,
        status: form.status || 'active',
        is_featured: form.is_featured,
        address: form.address.trim(),
        locality: form.locality.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        zip_code: form.zip_code.trim() || null,
        corridor: form.corridor.trim() || null,
        possession_date: form.possession_date || null,
        construction_status: form.construction_status,
        possession_status: form.possession_status.trim() || null,
        unit_pricing: units.filter((u) => u.unit_type.trim() || u.price.trim()),
        min_price: minPrice,
        max_price: maxPrice,
        amenities,
        floor_plans: floorPlanJson,
        total_towers: toNumOrNull(form.total_towers),
        total_units: toNumOrNull(form.total_units),
        project_area: form.project_area.trim() || null,
        rera_id: form.rera_id.trim() || null,
        featured_image: galleryUrls[0] ?? null,
        property_type: form.property_type.trim() || unitTypesSummary || null,
        reels: form.reels.trim() || null,
      };

      // 3. Insert property (retry once with a suffix if the slug is taken)
      let finalSlug = slug;
      let { error } = await supabase.from('properties').insert([{ ...row, slug: finalSlug }]);
      if (error?.code === '23505') {
        finalSlug = `${slug}-${String(stamp).slice(-4)}`;
        ({ error } = await supabase.from('properties').insert([{ ...row, slug: finalSlug }]));
      }
      if (error) throw error;

      // 4. Gallery rows
      if (galleryUrls.length) {
        const { error: imgErr } = await supabase
          .from('property_images')
          .insert(galleryUrls.map((image_url) => ({ property_id: id, image_url })));
        if (imgErr) console.error('property_images insert failed:', imgErr);
      }

      setMessage({ type: 'success', text: 'Project published. Redirecting…' });
      router.push(`/projects/${finalSlug}`);
    } catch (err: any) {
      console.error('Submit error:', err);
      if (uploadedPaths.length) await supabase.storage.from('property-images').remove(uploadedPaths);
      setMessage({ type: 'error', text: err?.message || 'Something went wrong while saving.' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- UI ---------- */
  return (
    <div className="ap">
      <style>{css}</style>

      <header className="ap-head">
        <div>
          <Link href="/admin" className="ap-back">← Back to dashboard</Link>
          <h1>Add a new project</h1>
          <p className="ap-sub">Fill in the details below. Fields marked * are required by the database.</p>
        </div>
        <button type="button" className="ap-btn ap-btn-ghost" onClick={() => setImportOpen((o) => !o)}>
          Import from JSON
        </button>
      </header>

      {importOpen && (
        <section className="ap-card">
          <h2>Import project data</h2>
          <p className="ap-hint">
            In Supabase, open the <code>properties</code> table, right-click a row and choose “Copy row as JSON”
            (or paste your own object using the same column names). Matching fields fill the form automatically.
          </p>
          <textarea
            rows={8}
            className="ap-mono"
            placeholder={'{\n  "title": "Skyline Heights",\n  "locality": "Baner",\n  "unit_pricing": [{"unit_type":"2 BHK","carpet_area":"750 sqft","price":"1.1Cr"}]\n}'}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <div className="ap-row-end">
            <button type="button" className="ap-btn ap-btn-ghost" onClick={() => setImportOpen(false)}>Cancel</button>
            <button type="button" className="ap-btn" onClick={applyImport} disabled={!importText.trim()}>Fill the form</button>
          </div>
        </section>
      )}

      {message && <div className={`ap-msg ap-msg-${message.type}`} role="status">{message.text}</div>}

      <form onSubmit={handleSubmit}>
        {/* Basics */}
        <section className="ap-card">
          <h2>Basics</h2>
          <div className="ap-grid">
            <Field label="Project title *" wide>
              <input required value={form.title} onChange={onField('title')} placeholder="e.g. Skyline Heights" />
            </Field>
            <Field label="URL slug" hint={slug ? `Page will live at /projects/${slug}` : 'Created from the title if left empty'} wide>
              <input value={form.slug} onChange={onField('slug')} placeholder="auto-generated" />
            </Field>
            <Field label="Project type">
              <select value={form.project_type} onChange={onField('project_type')}>
                <option value="apartment">Apartment</option>
                <option value="villa">Villa</option>
                <option value="plot">Plot</option>
                <option value="commercial">Commercial</option>
                <option value="penthouse">Penthouse</option>
              </select>
            </Field>
            <Field label="Listing type">
              <select value={form.listing_type} onChange={onField('listing_type')}>
                <option value="sale">Sale</option>
                <option value="rent">Rent</option>
                <option value="resale">Resale</option>
              </select>
            </Field>
            <Field label="Visibility">
              <select value={form.status} onChange={onField('status')}>
                <option value="active">Active (visible on site)</option>
                <option value="draft">Draft (hidden)</option>
                <option value="sold_out">Sold out</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
            <label className="ap-check">
              <input type="checkbox" checked={form.is_featured} onChange={(e) => set('is_featured', e.target.checked)} />
              <span>Feature this project on the home page</span>
            </label>
          </div>
        </section>

        {/* Location */}
        <section className="ap-card">
          <h2>Location</h2>
          <div className="ap-grid">
            <Field label="Locality / area *">
              <input required value={form.locality} onChange={onField('locality')} placeholder="e.g. Baner" />
            </Field>
            <Field label="Corridor" hint="e.g. Mumbai–Pune Expressway, Hinjewadi IT Park">
              <input value={form.corridor} onChange={onField('corridor')} />
            </Field>
            <Field label="Full address *" wide>
              <input required value={form.address} onChange={onField('address')} />
            </Field>
            <Field label="City *">
              <input required value={form.city} onChange={onField('city')} />
            </Field>
            <Field label="State *">
              <input required value={form.state} onChange={onField('state')} />
            </Field>
            <Field label="PIN code">
              <input inputMode="numeric" maxLength={6} value={form.zip_code} onChange={onField('zip_code')} />
            </Field>
          </div>
        </section>

        {/* Project details */}
        <section className="ap-card">
          <h2>Project details</h2>
          <div className="ap-grid">
            <Field label="MahaRERA registration no.">
              <input value={form.rera_id} onChange={onField('rera_id')} placeholder="e.g. P52100012345" />
            </Field>
            <Field label="Project area" hint="e.g. 5 acres">
              <input value={form.project_area} onChange={onField('project_area')} />
            </Field>
            <Field label="Total towers">
              <input type="number" min={0} value={form.total_towers} onChange={onField('total_towers')} />
            </Field>
            <Field label="Total units">
              <input type="number" min={0} value={form.total_units} onChange={onField('total_units')} />
            </Field>
            <Field label="Construction status">
              <select value={form.construction_status} onChange={onField('construction_status')}>
                <option value="under_construction">Under construction</option>
                <option value="ready_to_move">Ready to move</option>
                <option value="new_launch">New launch</option>
              </select>
            </Field>
            <Field label="Possession date">
              <input type="date" value={form.possession_date} onChange={onField('possession_date')} />
            </Field>
            <Field label="Possession note" hint="Shown as text, e.g. “Dec 2027 (RERA)”" wide>
              <input value={form.possession_status} onChange={onField('possession_status')} />
            </Field>
          </div>
        </section>

        {/* Pricing */}
        <section className="ap-card">
          <h2>Unit configurations & pricing</h2>
          <p className="ap-hint">
            Write prices as a number with L or Cr (65L, 1.2Cr). The starting price and price range are worked out from these rows.
          </p>
          <div className="ap-units">
            {units.map((u, i) => (
              <div className="ap-unit" key={i}>
                <input aria-label="Unit type" placeholder="Type (2 BHK)" value={u.unit_type} onChange={(e) => updateUnit(i, 'unit_type', e.target.value)} />
                <input aria-label="Carpet area" placeholder="Carpet area (750 sqft)" value={u.carpet_area} onChange={(e) => updateUnit(i, 'carpet_area', e.target.value)} />
                <input
                  aria-label="Price"
                  placeholder="Price (1.2Cr)"
                  value={u.price}
                  onChange={(e) => updateUnit(i, 'price', e.target.value)}
                  className={u.price && parsePrice(u.price) === null ? 'ap-invalid' : ''}
                />
                <span className="ap-unit-calc">{u.price ? formatINR(parsePrice(u.price)) : ''}</span>
                {units.length > 1 && (
                  <button type="button" className="ap-icon" aria-label="Remove row" onClick={() => setUnits(units.filter((_, idx) => idx !== i))}>✕</button>
                )}
              </div>
            ))}
          </div>
          <button type="button" className="ap-btn ap-btn-ghost" onClick={() => setUnits([...units, { unit_type: '', carpet_area: '', price: '' }])}>
            + Add unit type
          </button>

          <div className="ap-grid ap-gap-top">
            <Field label="Starting price (₹)" hint={form.min_price === '' ? `Auto: ${formatINR(autoMin)}` : `Showing as ${formatINR(minPrice)}`}>
              <input type="number" min={0} value={form.min_price} onChange={onField('min_price')} placeholder="auto" />
            </Field>
            <Field label="Highest price (₹)" hint={form.max_price === '' ? `Auto: ${formatINR(autoMax)}` : `Showing as ${formatINR(maxPrice)}`}>
              <input type="number" min={0} value={form.max_price} onChange={onField('max_price')} placeholder="auto" />
            </Field>
            <Field label="Configurations label" hint="Leave empty to use the unit types above" wide>
              <input value={form.property_type} onChange={onField('property_type')} placeholder="2 BHK, 3 BHK, 4 BHK" />
            </Field>
          </div>
        </section>

        {/* Content */}
        <section className="ap-card">
          <h2>Description & amenities</h2>
          <div className="ap-grid">
            <Field label="Overview summary" hint="One or two lines for listing cards" wide>
              <textarea rows={2} value={form.overview_summary} onChange={onField('overview_summary')} />
            </Field>
            <Field label="Full description" wide>
              <textarea rows={6} value={form.description} onChange={onField('description')} />
            </Field>
            <Field label="Amenities" hint="Type and press Enter or comma to add" wide>
              <div className="ap-chips">
                {amenities.map((a) => (
                  <span className="ap-chip" key={a}>
                    {a}
                    <button type="button" aria-label={`Remove ${a}`} onClick={() => setAmenities(amenities.filter((x) => x !== a))}>✕</button>
                  </span>
                ))}
                <input
                  value={amenityDraft}
                  placeholder={amenities.length ? 'Add another' : 'Swimming pool, Gym, Clubhouse'}
                  onChange={(e) => {
                    if (e.target.value.includes(',')) addAmenities(e.target.value);
                    else setAmenityDraft(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); addAmenities(amenityDraft); }
                    if (e.key === 'Backspace' && !amenityDraft && amenities.length) setAmenities(amenities.slice(0, -1));
                  }}
                  onBlur={() => addAmenities(amenityDraft)}
                />
              </div>
            </Field>
            <Field label="Reels / video links" hint="Instagram or YouTube links, one per line" wide>
              <textarea rows={2} value={form.reels} onChange={onField('reels')} />
            </Field>
          </div>
        </section>

        {/* Media */}
        <section className="ap-card">
          <h2>Images</h2>
          <p className="ap-hint">The first image is the cover shown on listing cards.</p>
          <input type="file" multiple accept="image/*" onChange={onPickImages} />
          {gallery.length > 0 && (
            <div className="ap-thumbs">
              {gallery.map((f, i) => (
                <figure key={`${f.name}-${i}`} className={i === 0 ? 'ap-thumb ap-cover' : 'ap-thumb'}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={galleryUrls[i]} alt={f.name} />
                  <figcaption>
                    {i === 0 ? <strong>Cover</strong> : <button type="button" onClick={() => makeCover(i)}>Make cover</button>}
                    <button type="button" onClick={() => setGallery(gallery.filter((_, idx) => idx !== i))}>Remove</button>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          <h3>Floor plans</h3>
          {floorPlans.map((fp, i) => (
            <div className="ap-fp" key={i}>
              <input placeholder="Title (2 BHK – Type A)" value={fp.title} onChange={(e) => setFloorPlans(floorPlans.map((p, idx) => (idx === i ? { ...p, title: e.target.value } : p)))} />
              {fp.url && !fp.file ? (
                <span className="ap-hint ap-grow">Existing image kept</span>
              ) : (
                <input className="ap-grow" type="file" accept="image/*,application/pdf" onChange={(e) => setFloorPlans(floorPlans.map((p, idx) => (idx === i ? { ...p, file: e.target.files?.[0] ?? null } : p)))} />
              )}
              <button type="button" className="ap-icon" aria-label="Remove floor plan" onClick={() => setFloorPlans(floorPlans.filter((_, idx) => idx !== i))}>✕</button>
            </div>
          ))}
          <button type="button" className="ap-btn ap-btn-ghost" onClick={() => setFloorPlans([...floorPlans, { title: '', url: '', file: null }])}>
            + Add floor plan
          </button>
        </section>

        <div className="ap-savebar">
          <div className="ap-summary">
            <strong>{form.title || 'Untitled project'}</strong>
            <span>
              {[form.locality, form.city].filter(Boolean).join(', ') || 'No location yet'} · {formatINR(minPrice)}
              {maxPrice && maxPrice !== minPrice ? ` – ${formatINR(maxPrice)}` : ''}
            </span>
          </div>
          <button type="submit" className="ap-btn ap-btn-primary" disabled={saving}>
            {saving ? 'Publishing…' : 'Publish project'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------- Small field wrapper ---------- */
function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`ap-field${wide ? ' ap-wide' : ''}`}>
      <span className="ap-label">{label}</span>
      {children}
      {hint && <span className="ap-hint">{hint}</span>}
    </label>
  );
}

/* ---------- Styles ---------- */
const css = `
.ap{--ink:#1c2430;--muted:#657084;--line:#dde2ea;--paper:#f5f6f8;--card:#fff;--accent:#0f5c5c;--accent-ink:#fff;--bad:#b3261e;--ok:#18794e;
  max-width:880px;margin:0 auto;padding:32px 20px 120px;color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.5}
@media (prefers-color-scheme:dark){.ap{--ink:#e8ecf2;--muted:#98a3b6;--line:#2c3544;--paper:#0f141b;--card:#171e28;--accent:#4fb3b3;--accent-ink:#06201f;--bad:#ff8a80;--ok:#6fd3a0}}
.ap *{box-sizing:border-box}
.ap h1{font-size:28px;margin:6px 0 4px;letter-spacing:-.01em}
.ap h2{font-size:17px;margin:0 0 16px}
.ap h3{font-size:15px;margin:28px 0 10px}
.ap code{background:var(--paper);padding:1px 5px;border-radius:4px;font-size:.9em}
.ap-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:20px}
.ap-back{font-size:13px;color:var(--muted);text-decoration:none}
.ap-back:hover{text-decoration:underline}
.ap-sub{margin:0;color:var(--muted);font-size:14px}
.ap-card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:22px;margin-bottom:18px}
.ap-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.ap-gap-top{margin-top:20px}
.ap-wide{grid-column:1/-1}
.ap-field{display:flex;flex-direction:column;gap:5px}
.ap-label{font-size:13px;font-weight:600}
.ap-hint{font-size:12px;color:var(--muted)}
.ap input:not([type=checkbox]):not([type=file]),.ap select,.ap textarea{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink);font:inherit;font-size:14px}
.ap textarea{resize:vertical}
.ap input:focus-visible,.ap select:focus-visible,.ap textarea:focus-visible,.ap button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.ap-mono{font-family:ui-monospace,Menlo,Consolas,monospace!important;font-size:13px!important}
.ap-check{display:flex;align-items:center;gap:10px;font-size:14px;align-self:end;padding-bottom:9px}
.ap-units{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.ap-unit{display:grid;grid-template-columns:1fr 1.2fr 1fr 80px 28px;gap:8px;align-items:center}
.ap-unit-calc{font-size:12px;color:var(--muted)}
.ap-invalid{border-color:var(--bad)!important}
.ap-icon{border:none;background:none;color:var(--muted);cursor:pointer;font-size:14px;padding:4px}
.ap-icon:hover{color:var(--bad)}
.ap-btn{padding:9px 16px;border-radius:7px;border:1px solid var(--accent);background:var(--accent);color:var(--accent-ink);font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.ap-btn:disabled{opacity:.55;cursor:not-allowed}
.ap-btn-ghost{background:transparent;color:var(--accent)}
.ap-btn-primary{padding:11px 22px}
.ap-row-end{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
.ap-chips{display:flex;flex-wrap:wrap;gap:6px;padding:6px;border:1px solid var(--line);border-radius:7px;background:var(--card)}
.ap-chips input{flex:1;min-width:140px;border:none!important;padding:5px!important}
.ap-chips input:focus-visible{outline:none}
.ap-chip{display:inline-flex;align-items:center;gap:6px;background:var(--paper);border:1px solid var(--line);border-radius:999px;padding:3px 6px 3px 11px;font-size:13px}
.ap-chip button{border:none;background:none;cursor:pointer;color:var(--muted);font-size:11px}
.ap-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;margin-top:14px}
.ap-thumb{margin:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--paper)}
.ap-thumb img{display:block;width:100%;height:92px;object-fit:cover}
.ap-thumb figcaption{display:flex;justify-content:space-between;gap:6px;padding:6px 8px;font-size:12px}
.ap-thumb button{border:none;background:none;color:var(--accent);cursor:pointer;font-size:12px;padding:0}
.ap-cover{border-color:var(--accent)}
.ap-fp{display:flex;gap:8px;align-items:center;margin-bottom:8px}
.ap-fp>input:first-child{max-width:260px}
.ap-grow{flex:1;min-width:0}
.ap-msg{padding:12px 14px;border-radius:8px;margin-bottom:18px;font-size:14px;border:1px solid}
.ap-msg-error{color:var(--bad);border-color:var(--bad)}
.ap-msg-success{color:var(--ok);border-color:var(--ok)}
.ap-msg-info{color:var(--accent);border-color:var(--accent)}
.ap-savebar{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:12px max(20px,calc((100vw - 840px)/2));background:var(--card);border-top:1px solid var(--line);z-index:10}
.ap-summary{display:flex;flex-direction:column;min-width:0;font-size:13px}
.ap-summary strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ap-summary span{color:var(--muted)}
@media (max-width:640px){
  .ap-grid{grid-template-columns:1fr}
  .ap-unit{grid-template-columns:1fr 1fr;}
  .ap-unit-calc{grid-column:1}
  .ap-head{flex-direction:column}
  .ap-fp{flex-wrap:wrap}
}
`;