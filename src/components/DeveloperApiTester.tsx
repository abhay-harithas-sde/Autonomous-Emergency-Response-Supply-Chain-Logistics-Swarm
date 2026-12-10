import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { buildApiCodeSnippet, ENDPOINTS } from './apiSamples';
import { Code2, Copy, Play, Server, Wifi } from 'lucide-react';

/** Interactive multi-language API docs and live authenticated endpoint explorer. */
export const DeveloperApiTester: React.FC = () => {
  const { apiFetch } = useAuth();
  const [selectedEndpoint, setSelectedEndpoint] = useState(0);
  const [snippetLang, setSnippetLang] = useState<'CURL' | 'TS' | 'PY'>('CURL');
  const [copied, setCopied] = useState(false);
  const [runningApi, setRunningApi] = useState(false);
  const [apiResponse, setApiResponse] = useState<string>('');
  const [apiMeta, setApiMeta] = useState<{ status: number; ms: number } | null>(null);

  const ep = ENDPOINTS[selectedEndpoint] ?? ENDPOINTS[0];
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000';
  const codeSnippet = buildApiCodeSnippet(ep, origin, snippetLang);

  const runEndpoint = async () => {
    setRunningApi(true);
    const t0 = performance.now();
    try {
      const res = await apiFetch(ep.path, { method: ep.method });
      const data = await res.json();
      setApiMeta({ status: res.status, ms: Math.round(performance.now() - t0) });
      setApiResponse(JSON.stringify(data, null, 2));
    } catch (err) {
      setApiMeta({ status: 0, ms: Math.round(performance.now() - t0) });
      setApiResponse(String(err));
    } finally {
      setRunningApi(false);
    }
  };

  const copySnippet = () => {
    void navigator.clipboard?.writeText(codeSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
          <Server className="w-3.5 h-3.5" />
          API Docs &amp; Live Explorer
        </span>
        <a
          href="/api/v1/openapi.json"
          target="_blank"
          rel="noreferrer"
          className="text-[10px] text-cyan-300 hover:underline flex items-center gap-1"
        >
          <Code2 className="w-3 h-3" />
          OpenAPI 3.0.3
        </a>
      </div>

      <select
        aria-label="Select API endpoint to test"
        value={selectedEndpoint}
        onChange={(e) => setSelectedEndpoint(Number(e.target.value))}
        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-100"
      >
        {ENDPOINTS.map((item, idx) => (
          <option key={item.path} value={idx}>
            {item.method} {item.path}
          </option>
        ))}
      </select>

      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
        <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
        {ep.desc}
      </div>

      <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-2 py-1 bg-slate-900 border-b border-slate-800 text-[10px]">
          <div className="flex items-center gap-1">
            {(['CURL', 'TS', 'PY'] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setSnippetLang(lang)}
                className={`px-2 py-0.5 rounded font-mono cursor-pointer ${
                  snippetLang === lang
                    ? 'bg-cyan-500/20 text-cyan-200 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'CURL' ? 'cURL' : lang === 'TS' ? 'TypeScript' : 'Python'}
              </button>
            ))}
          </div>
          <button
            onClick={copySnippet}
            className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="p-2 text-[10px] font-mono text-sky-200 whitespace-pre-wrap break-all leading-relaxed">
          {codeSnippet}
        </pre>
      </div>

      <button
        onClick={runEndpoint}
        disabled={runningApi}
        className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Play className="w-3 h-3" />
        {runningApi ? 'Executing...' : 'Try-It-Out (Live Request)'}
      </button>

      {apiMeta && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span
              className={
                apiMeta.status >= 200 && apiMeta.status < 300 ? 'text-emerald-400' : 'text-rose-400'
              }
            >
              HTTP {apiMeta.status}
            </span>
            <span className="text-slate-400">{apiMeta.ms} ms</span>
          </div>
          <pre
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-label="API JSON response"
            className="max-h-48 overflow-auto p-2 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-mono text-cyan-200 whitespace-pre-wrap break-words leading-relaxed"
          >
            {apiResponse}
          </pre>
        </div>
      )}
    </div>
  );
};
