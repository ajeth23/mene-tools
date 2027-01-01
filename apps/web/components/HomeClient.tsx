"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileVideo, Search, ShieldCheck, X } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ToolIcon";
import { TOOLS_LIST, getToolPath, ToolMetadata } from "@/lib/tools-config";

const categories = ["All", "PDF", "Images", "Developers", "Productivity", "Media"];

function ToolCard({ tool }: { tool: ToolMetadata }) {
  return (
    <Link
      className={`tool-card ${tool.isNew ? "is-new" : ""}`}
      href={getToolPath(tool.category, tool.slug)}
    >
      <div className="tool-card-top">
        <span className="tool-card-icon">
          <ToolIcon name={tool.iconName} size={20} />
        </span>
        <div className="tool-card-top-right">
          {tool.isNew && <span className="new-badge">New</span>}
          <ArrowRight className="card-arrow" size={17} strokeWidth={1.7} />
        </div>
      </div>

      <h3>{tool.name}</h3>
      <p>{tool.description}</p>

      <div className="tool-card-footer">
        <span className="card-category">{tool.category}</span>
        <span className="card-action">Open tool</span>
      </div>
    </Link>
  );
}

export default function HomeClient() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const syncUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const queryParam = params.get("q");
      if (queryParam) {
        setSearch(queryParam);
      }

      const hash = decodeURIComponent(window.location.hash);
      const selected = hash.replace("#category-", "");
      if (categories.includes(selected)) {
        setCategory(selected);
        if (!queryParam) setSearch("");
      } else if (!hash) {
        setCategory("All");
      }
      if (hash === "#tool-search") input.current?.focus();
    };
    syncUrl();
    window.addEventListener("hashchange", syncUrl);
    return () => {
      window.removeEventListener("hashchange", syncUrl);
    };
  }, []);

  const filtered = TOOLS_LIST.filter((t) => {
    const matchesCategory = category === "All" || category === t.category;
    const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return matchesCategory;
    const haystack = `${t.name} ${t.description} ${t.category} ${t.seoTitle} ${(
      t.keywords || []
    ).join(" ")}`.toLowerCase();
    return matchesCategory && words.every((word) => haystack.includes(word));
  });

  const orderedTools = [...filtered].sort(
    (a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew))
  );

  const imageMetadataTool = TOOLS_LIST.find((t) => t.slug === "image-metadata-remover");
  const videoMetadataTool = TOOLS_LIST.find((t) => t.slug === "video-metadata-remover");
  const spotlightTools = [
    ...(category === "All" || category === "Images" ? [imageMetadataTool] : []),
    ...(category === "All" || category === "Media" ? [videoMetadataTool] : []),
  ].filter((t): t is ToolMetadata => Boolean(t));

  const selectCategory = (cat: string) => {
    setCategory(cat);
    const nextUrl = cat === "All" ? "/" : `/#category-${cat}`;
    window.history.replaceState(null, "", nextUrl);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {/* Swiss Editorial Hero */}
        <section className="home-hero">
          <h1>
            Private everyday
            <span className="hero-accent">tools.</span>
          </h1>
          <p>
            Fast, browser-native utilities for PDFs, images, video, and code.
            <br className="hidden sm:block" /> Zero uploads, no accounts — everything runs locally on your device.
          </p>
        </section>

        {/* Full-Width Minimal Search + Editorial Underline Category Tabs */}
        <section className="discovery-bar" aria-label="Find tools">
          <div className="search-box">
            <Search size={18} strokeWidth={1.7} />
            <input
              ref={input}
              id="tool-search"
              type="search"
              aria-label="Search tools"
              placeholder="Search tools..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>⌘ K</kbd>
            )}
          </div>

          <div className="category-tabs" aria-label="Filter by category">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                className={category === cat ? "is-active" : ""}
                onClick={() => selectCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {/* Clean Rectangular New Feature Spotlight (Image & Video Metadata Removers) */}
        {!search && spotlightTools.length > 0 && (
          <section className="new-spotlight" aria-label="New tools highlight">
            <div
              className={`new-spotlight-grid ${
                spotlightTools.length === 1 ? "is-single" : ""
              }`}
            >
              {spotlightTools.map((tool) => {
                const isVideo = tool.slug === "video-metadata-remover";
                return (
                  <Link
                    key={tool.slug}
                    href={getToolPath(tool.category, tool.slug)}
                    className="new-spotlight-card"
                  >
                    <div className="new-spotlight-left">
                      <span className="new-spotlight-icon">
                        {isVideo ? (
                          <FileVideo size={32} strokeWidth={1.6} />
                        ) : (
                          <ShieldCheck size={32} strokeWidth={1.6} />
                        )}
                      </span>
                      <div>
                        <div className="new-spotlight-title-row">
                          <h2>{tool.name}</h2>
                          <span className="new-badge">New</span>
                        </div>
                        <p>{tool.description}</p>
                      </div>
                    </div>
                    <ArrowRight
                      className="new-spotlight-arrow"
                      size={19}
                      strokeWidth={1.7}
                    />
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* All Utilities 3-Column Rectangular Grid */}
        <section aria-label="Utilities">
          <div className="tools-header">
            <h2>
              {search
                ? `Results for “${search}”`
                : category === "All"
                ? "All utilities"
                : `${
                    category === "Developers"
                      ? "Developer"
                      : category === "Images"
                      ? "Image"
                      : category
                  } tools`}
            </h2>
            <span className="result-count" role="status">
              {orderedTools.length}{" "}
              {orderedTools.length === 1 ? "tool" : "tools"}
            </span>
          </div>

          {orderedTools.length ? (
            <div className="tools-grid">
              {orderedTools.map((t) => (
                <ToolCard key={t.slug} tool={t} />
              ))}
            </div>
          ) : (
            <div className="empty-results">
              <Search size={26} strokeWidth={1.6} />
              <h3>No matching tools</h3>
              <p>Try another keyword or clear your category filter.</p>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setSearch("");
                  selectCategory("All");
                }}
              >
                Show all tools <ArrowRight size={15} />
              </button>
            </div>
          )}
        </section>

        {/* Minimal Editorial Privacy Footer Strip */}
        <div className="home-privacy-strip">
          <div className="home-privacy-left">
            <ShieldCheck size={18} strokeWidth={1.7} />
            <span>
              <strong>Private by architecture.</strong> All files are processed
              locally inside your browser and never leave your device.
            </span>
          </div>
          <Link href="/privacy">
            Privacy promise <ArrowRight size={14} />
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
