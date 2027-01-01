"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  FileImage,
  FileVideo,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Star,
  Sun,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import ToolIcon from "@/components/ToolIcon";
import { TOOLS_LIST, getToolPath, ToolMetadata } from "@/lib/tools-config";

const NAV_CATEGORIES = [
  { name: "PDF", label: "PDF" },
  { name: "Images", label: "Images" },
  { name: "Developers", label: "Developers" },
  { name: "Productivity", label: "Productivity" },
  { name: "Media", label: "Media" },
];

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();

  const [dark, setDark] = useState(false);
  const [activeHashCat, setActiveHashCat] = useState<string>("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [metaMenuOpen, setMetaMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);

  const cmdInputRef = useRef<HTMLInputElement>(null);
  const savedDropdownRef = useRef<HTMLDivElement>(null);
  const metaDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      setDark(document.documentElement.classList.contains("dark"));
      const hash = decodeURIComponent(window.location.hash || "");
      setActiveHashCat(hash.startsWith("#category-") ? hash.replace("#category-", "") : "");
      for (const [key, setter] of [
        ["mene_favorites", setFavorites],
        ["mene_recents", setRecents],
      ] as const) {
        try {
          const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
          setter(
            Array.isArray(value)
              ? value.filter((s): s is string => typeof s === "string")
              : []
          );
        } catch {
          setter([]);
        }
      }
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [pathname]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSavedOpen(false);
        setMetaMenuOpen(false);
        setMobileMenuOpen(false);
        setCmdOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setCmdOpen(false);
        setSavedOpen(false);
        setMetaMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!savedOpen && !metaMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        savedDropdownRef.current &&
        !savedDropdownRef.current.contains(e.target as Node)
      ) {
        setSavedOpen(false);
      }
      if (
        metaDropdownRef.current &&
        !metaDropdownRef.current.contains(e.target as Node)
      ) {
        setMetaMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [savedOpen, metaMenuOpen]);

  useEffect(() => {
    if (!cmdOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => cmdInputRef.current?.focus(), 10);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
  }, [cmdOpen]);

  const openCommandPalette = () => {
    setCmdQuery("");
    setSelectedIndex(0);
    setSavedOpen(false);
    setMobileMenuOpen(false);
    setCmdOpen(true);
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // Theme still updates without storage access
    }
  };

  const cmdResults = useMemo<ToolMetadata[]>(() => {
    const words = cmdQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return words.length === 0
      ? [...TOOLS_LIST].sort(
          (a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew))
        )
      : TOOLS_LIST.filter((t) => {
          const haystack = `${t.name} ${t.description} ${t.category} ${t.seoTitle} ${(
            t.keywords || []
          ).join(" ")}`.toLowerCase();
          return words.every((w) => haystack.includes(w));
        });
  }, [cmdQuery]);

  const clampedIndex =
    cmdResults.length > 0 ? Math.min(selectedIndex, cmdResults.length - 1) : 0;

  const navigateToTool = (tool: ToolMetadata) => {
    setCmdOpen(false);
    setSavedOpen(false);
    setMobileMenuOpen(false);
    router.push(getToolPath(tool.category, tool.slug));
  };

  const handleCmdInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (cmdResults.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % cmdResults.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (cmdResults.length > 0) {
        setSelectedIndex(
          (prev) => (prev - 1 + cmdResults.length) % cmdResults.length
        );
      }
    } else if (e.key === "Enter" && cmdResults[clampedIndex]) {
      e.preventDefault();
      navigateToTool(cmdResults[clampedIndex]);
    }
  };

  const favoriteTools = favorites
    .map((slug) => TOOLS_LIST.find((t) => t.slug === slug))
    .filter((t): t is ToolMetadata => Boolean(t));

  const recentTools = recents
    .slice(0, 4)
    .map((slug) => TOOLS_LIST.find((t) => t.slug === slug))
    .filter((t): t is ToolMetadata => Boolean(t));

  const isMetadataPage =
    pathname === "/images/metadata-remover" ||
    pathname === "/images/image-metadata-remover" ||
    pathname === "/media/video-metadata-remover" ||
    pathname === "/media/ai-metadata-remover" ||
    pathname === "/media/metadata-remover";

  return (
    <>
      <header className="site-navbar">
        <div className="site-navbar-inner">
          {/* Left: Brand */}
          <Link
            href="/"
            className="navbar-brand"
            onClick={() => {
              setMobileMenuOpen(false);
              setActiveHashCat("");
            }}
          >
            <BrandLogo showText={false} iconClassName="w-7 h-7" />
            <span>
              Mene<span className="brand-muted"> Tools</span>
            </span>
          </Link>

          {/* Center: Clean Editorial Links with Orange Active Underline */}
          <nav className="navbar-links" aria-label="Main navigation">
            <Link
              href="/"
              onClick={() => setActiveHashCat("")}
              className={`navbar-link ${
                pathname === "/" && !activeHashCat ? "is-active" : ""
              }`}
            >
              All
            </Link>
            {NAV_CATEGORIES.map(({ name, label }) => {
              const catPath = `/${name.toLowerCase()}`;
              const isCatActive =
                pathname === catPath ||
                (pathname === "/" && activeHashCat === name) ||
                (!isMetadataPage && pathname.startsWith(`${catPath}/`));
              return (
                <Link
                  key={name}
                  href={catPath}
                  onClick={() => setActiveHashCat("")}
                  className={`navbar-link ${isCatActive ? "is-active" : ""}`}
                >
                  {label}
                </Link>
              );
            })}
            <div className="navbar-popover-wrap flex items-stretch" ref={metaDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setMetaMenuOpen((prev) => !prev);
                  setSavedOpen(false);
                }}
                aria-expanded={metaMenuOpen}
                className={`navbar-link navbar-link-new ${
                  isMetadataPage ? "is-active" : ""
                }`}
              >
                <span>Metadata Remover</span>
                <span className="new-badge">New</span>
                <ChevronDown size={13} />
              </button>

              {metaMenuOpen && (
                <div className="navbar-popover navbar-popover-left" role="menu">
                  <div className="popover-section">
                    <p className="popover-heading">
                      <ShieldCheck size={12} /> Local Metadata Cleaners
                    </p>
                    <Link
                      href="/images/metadata-remover"
                      className="popover-item"
                      onClick={() => setMetaMenuOpen(false)}
                    >
                      <FileImage size={16} />
                      <span>Image Metadata Remover</span>
                      <ArrowRight size={13} className="popover-arrow" />
                    </Link>
                    <Link
                      href="/media/video-metadata-remover"
                      className="popover-item"
                      onClick={() => setMetaMenuOpen(false)}
                    >
                      <FileVideo size={16} />
                      <span>Video Metadata Remover</span>
                      <ArrowRight size={13} className="popover-arrow" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right: Minimal Monochrome Controls (Search | Theme + Saved/Menu) */}
          <div className="navbar-right">
            <button
              type="button"
              onClick={openCommandPalette}
              className="nav-icon-btn"
              aria-label="Search tools (Command K)"
              title="Search tools (⌘K)"
            >
              <Search size={18} strokeWidth={1.8} />
            </button>

            <span className="navbar-divider" aria-hidden="true" />

            <button
              type="button"
              className="nav-icon-btn"
              onClick={toggleTheme}
              aria-label={dark ? "Use light theme" : "Use dark theme"}
              title={dark ? "Light theme" : "Dark theme"}
            >
              {dark ? (
                <Sun size={18} strokeWidth={1.8} />
              ) : (
                <Moon size={18} strokeWidth={1.8} />
              )}
            </button>

            {/* Saved / Recents / Quick Menu */}
            <div className="navbar-popover-wrap" ref={savedDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth <= 960) {
                    setMobileMenuOpen((prev) => !prev);
                  } else {
                    setSavedOpen((prev) => !prev);
                  }
                }}
                className={`nav-icon-btn ${savedOpen || mobileMenuOpen ? "is-active" : ""}`}
                aria-label="Saved tools and menu"
                aria-expanded={savedOpen || mobileMenuOpen}
                title="Saved & recent tools"
              >
                {mobileMenuOpen ? (
                  <X size={18} strokeWidth={1.8} />
                ) : (
                  <Menu size={18} strokeWidth={1.8} />
                )}
                {favoriteTools.length > 0 && (
                  <span className="icon-badge-dot" aria-hidden="true" />
                )}
              </button>

              {savedOpen && (
                <div className="navbar-popover" role="menu">
                  <div className="popover-section">
                    <p className="popover-heading">
                      <Star size={12} /> Saved tools
                    </p>
                    {favoriteTools.length > 0 ? (
                      favoriteTools.map((tool) => (
                        <Link
                          key={tool.slug}
                          href={getToolPath(tool.category, tool.slug)}
                          className="popover-item"
                          onClick={() => setSavedOpen(false)}
                        >
                          <ToolIcon name={tool.iconName} size={15} />
                          <span>{tool.name}</span>
                          <ArrowRight size={13} className="popover-arrow" />
                        </Link>
                      ))
                    ) : (
                      <p className="popover-empty">
                        Save your go-to tools from any tool page.
                      </p>
                    )}
                  </div>

                  <div className="popover-divider" />

                  <div className="popover-section">
                    <p className="popover-heading">
                      <Clock3 size={12} /> Recently used
                    </p>
                    {recentTools.length > 0 ? (
                      recentTools.map((tool) => (
                        <Link
                          key={tool.slug}
                          href={getToolPath(tool.category, tool.slug)}
                          className="popover-item"
                          onClick={() => setSavedOpen(false)}
                        >
                          <ToolIcon name={tool.iconName} size={15} />
                          <span>{tool.name}</span>
                          <ArrowRight size={13} className="popover-arrow" />
                        </Link>
                      ))
                    ) : (
                      <p className="popover-empty">
                        Tools you open appear here automatically.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <div className="navbar-mobile-drawer">
            <Link
              href="/images/metadata-remover"
              className="mobile-drawer-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              <FileImage size={16} />
              <span>Image Metadata Remover</span>
              <span className="new-badge">New</span>
            </Link>
            <Link
              href="/media/video-metadata-remover"
              className="mobile-drawer-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              <FileVideo size={16} />
              <span>Video Metadata Remover</span>
              <span className="new-badge">New</span>
            </Link>
            <Link
              href="/"
              className={`mobile-drawer-link ${pathname === "/" ? "is-active" : ""}`}
              onClick={() => setMobileMenuOpen(false)}
            >
              <span>All tools</span>
              <span className="drawer-count">{TOOLS_LIST.length}</span>
            </Link>
            {NAV_CATEGORIES.map(({ name, label }) => (
              <Link
                key={name}
                href={`/${name.toLowerCase()}`}
                className="mobile-drawer-link"
                onClick={() => setMobileMenuOpen(false)}
              >
                <span>{label}</span>
                <span className="drawer-count">
                  {TOOLS_LIST.filter((t) => t.category === name).length}
                </span>
              </Link>
            ))}
          </div>
        )}
      </header>

      {/* Command Palette Modal (⌘K / Ctrl+K) */}
      {cmdOpen && (
        <div
          className="cmd-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Quick tool search"
          onClick={() => setCmdOpen(false)}
        >
          <div className="cmd-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cmd-input-row">
              <Search size={18} className="cmd-search-icon" />
              <input
                ref={cmdInputRef}
                type="text"
                value={cmdQuery}
                onChange={(e) => {
                  setCmdQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleCmdInputKeyDown}
                placeholder="Search tools, formats, or actions (e.g. EXIF, PDF, MP4, JSON)…"
                aria-label="Search tools"
              />
              {cmdQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setCmdQuery("");
                    setSelectedIndex(0);
                    cmdInputRef.current?.focus();
                  }}
                  className="cmd-clear"
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
              <kbd className="cmd-esc">ESC</kbd>
            </div>

            <div className="cmd-list" role="listbox">
              {cmdResults.length > 0 ? (
                cmdResults.map((tool, index) => {
                  const isSelected = index === clampedIndex;
                  return (
                    <button
                      key={tool.slug}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={() => navigateToTool(tool)}
                      className={`cmd-item ${isSelected ? "is-selected" : ""}`}
                    >
                      <span className="cmd-item-icon">
                        <ToolIcon name={tool.iconName} size={18} />
                      </span>
                      <span className="cmd-item-text">
                        <span className="cmd-item-title">
                          {tool.name}
                          {tool.isNew && <span className="new-badge">New</span>}
                        </span>
                        <span className="cmd-item-desc">{tool.description}</span>
                      </span>
                      <span className="cmd-item-cat">{tool.category}</span>
                    </button>
                  );
                })
              ) : (
                <div className="cmd-empty">
                  <p>No tools match “{cmdQuery}”.</p>
                </div>
              )}
            </div>

            <div className="cmd-footer">
              <span>
                <ShieldCheck size={13} /> 100% client-side • Files stay on your device
              </span>
              <span className="cmd-hints">
                <kbd>↑↓</kbd> Navigate <kbd>↵</kbd> Open
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
