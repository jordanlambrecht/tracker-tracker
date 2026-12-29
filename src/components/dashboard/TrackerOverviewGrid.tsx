// src/components/dashboard/TrackerOverviewGrid.tsx
"use client"

import { useAutoAnimate } from "@formkit/auto-animate/react"
import { ExternalLinkIcon, FavoriteStarIcon, InfinitySign, PlusIcon } from "@icons"
import clsx from "clsx"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { TrackerDefunctBanner } from "@/components/TrackerDefunctBanner"
import {
  Checkbox,
  ChevronToggle,
  FilterPill,
  Notice,
  RedactedText,
  StatusDot,
} from "@/components/ui"
import {
  registryEntryFor,
  type TrackerRegistryEntry,
  trackerHomeUrl,
} from "@/data/tracker-registry"
import { ALL_TRACKERS } from "@/data/trackers"
import { useClickOutside } from "@/hooks/useClickOutside"
import { formatAccountAge, formatJoinedDate, formatRatioDisplay } from "@/lib/formatters"
import { getHealthDot, getHealthLabel, getTrackerHealth } from "@/lib/tracker-status"
import type { TrackerSummary } from "@/types/api"

const FILTER_THRESHOLD = 6

interface TrackerOverviewGridProps {
  trackers: TrackerSummary[]
  showHealthIndicators?: boolean
}

function TrackerOverviewGrid({ trackers, showHealthIndicators = true }: TrackerOverviewGridProps) {
  const router = useRouter()
  const [gridRef] = useAutoAnimate({ duration: 200 })
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)

  useClickOutside(pickerRef, () => setPickerOpen(false), pickerOpen)

  // Load draft quicklinks from DB on mount
  useEffect(() => {
    async function loadQuicklinks() {
      try {
        const res = await fetch("/api/settings/quicklinks")
        if (!res.ok) return
        const data = (await res.json()) as { slugs: string[] }
        const dbSlugs = Array.isArray(data.slugs) ? data.slugs : []
        setSelectedDrafts(dbSlugs)
      } catch {
        // Silently ignore fetch failures
      }
    }

    loadQuicklinks()
  }, [])

  async function saveSlugs(slugs: string[]) {
    try {
      await fetch("/api/settings/quicklinks", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slugs }),
      })
    } catch {
      // Silently ignore save failures
    }
  }

  const draftTrackers = ALL_TRACKERS.filter((t: TrackerRegistryEntry) => t.draft)
  const selectedDraftTrackers = draftTrackers.filter((t: TrackerRegistryEntry) =>
    selectedDrafts.includes(t.slug)
  )

  // Resolve each tracker's registry entry once. The cards need defunct status
  // and categories, and the lookup scans the registry on every call.
  const { trackerEntries, allCategories } = useMemo(() => {
    const entryMap = new Map<number, TrackerRegistryEntry | undefined>()
    const catSet = new Set<string>()
    for (const t of trackers) {
      const entry = registryEntryFor(t)
      entryMap.set(t.id, entry)
      for (const c of entry?.contentCategories ?? []) catSet.add(c)
    }
    return {
      trackerEntries: entryMap,
      allCategories: [...catSet].sort(),
    }
  }, [trackers])

  const showFilters = trackers.length > FILTER_THRESHOLD
  const hasFavorites = trackers.some((t) => t.isFavorite)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // Count active filters for mobile badge
  const activeFilterCount = (favoritesOnly ? 1 : 0) + (categoryFilter ? 1 : 0)

  // Apply filters
  const filteredTrackers = useMemo(() => {
    let result = trackers
    if (showFilters && favoritesOnly) {
      result = result.filter((t) => t.isFavorite)
    }
    if (showFilters && categoryFilter) {
      result = result.filter((t) => {
        const cats = trackerEntries.get(t.id)?.contentCategories ?? []
        return cats.includes(categoryFilter)
      })
    }
    return result
  }, [trackers, showFilters, favoritesOnly, categoryFilter, trackerEntries])

  function toggleDraft(slug: string) {
    const next = selectedDrafts.includes(slug)
      ? selectedDrafts.filter((s) => s !== slug)
      : [...selectedDrafts, slug]
    setSelectedDrafts(next)
    saveSlugs(next)
  }

  if (trackers.length === 0 && selectedDraftTrackers.length === 0) return null

  return (
    <div className="flex flex-col gap-3">
      {showFilters && (
        <div className="flex flex-col gap-2">
          {/* Mobile toggle */}
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className="flex md:hidden items-center gap-2 px-2.5 py-1.5 text-xs font-mono text-muted hover:text-secondary transition-colors cursor-pointer border-none bg-transparent"
            aria-expanded={filtersOpen}
          >
            <ChevronToggle expanded={filtersOpen} />
            Filters
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center w-4 h-4 text-3xs font-semibold text-accent nm-raised-sm rounded-nm-pill">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Filter pills: always visible on md+, collapsible on mobile */}
          <div
            className={clsx(
              "flex-wrap items-center gap-2",
              filtersOpen ? "flex" : "hidden md:flex"
            )}
          >
            {/* Favorites toggle */}
            {hasFavorites && (
              <FilterPill
                active={favoritesOnly}
                onClick={() => setFavoritesOnly((v) => !v)}
                activeColor="text-accent"
                className="inline-flex items-center gap-1"
              >
                <FavoriteStarIcon
                  width="12"
                  height="12"
                  fill={favoritesOnly ? "currentColor" : "none"}
                />
                Favorites
              </FilterPill>
            )}

            {hasFavorites && allCategories.length > 0 && (
              <span className="w-px h-4 bg-border shrink-0" />
            )}

            {/* Category pills */}
            {allCategories.length > 0 && (
              <>
                <FilterPill
                  active={categoryFilter === null}
                  onClick={() => setCategoryFilter(null)}
                  text="All"
                />
                {allCategories.map((cat) => (
                  <FilterPill
                    key={cat}
                    active={categoryFilter === cat}
                    onClick={() => setCategoryFilter(categoryFilter === cat ? null : cat)}
                    text={cat}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      )}

      <div
        ref={gridRef}
        className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3"
      >
        {/* Active tracker cards */}
        {filteredTrackers.map((t) => {
          const health = getTrackerHealth(t)
          const entry = trackerEntries.get(t.id)
          return (
            // The card's own chrome (border, hover lift, rounding) lives on this
            // wrapper rather than on the navigation button, so the defunct banner
            // can sit inside the same cell without nesting a button inside a
            // button. Nested buttons are invalid HTML and swallow the inner click.
            <div
              key={t.id}
              className="flex flex-col nm-interactive-sm h-full rounded-nm-md overflow-hidden"
              style={{ borderLeft: `3px solid ${t.color}` }}
            >
              <button
                type="button"
                onClick={() => router.push(`/trackers/${t.id}`)}
                className="flex flex-col gap-2 px-4 py-3 cursor-pointer text-left flex-1 bg-transparent border-none"
              >
                {/* Row 1: Status + name + ratio + external link. The min height keeps
                    the link's row height on a card that has no link. */}
                <div className="flex items-center gap-2.5 w-full min-h-7">
                  {showHealthIndicators && (
                    <StatusDot
                      {...getHealthDot(health)}
                      size="sm"
                      color={health === "healthy" ? t.color : undefined}
                    />
                  )}
                  <span className="font-sans text-sm font-semibold text-primary whitespace-nowrap flex-1 truncate">
                    {t.name}
                  </span>
                  <span className="font-mono text-xs text-tertiary tabular-nums shrink-0">
                    {t.latestStats?.ratioIsInfinite ? (
                      <>
                        <InfinitySign />x
                      </>
                    ) : (
                      formatRatioDisplay(t.latestStats?.ratio)
                    )}
                  </span>
                  {/* A linked row's address is its registry entry's. An unlinked row's
                      is only the copy stored when it was added. */}
                  {t.linked && (
                    <a
                      href={trackerHomeUrl(t)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nm-inset-sm bg-control-bg w-7 h-7 flex items-center justify-center text-muted hover:text-accent transition-colors duration-150 shrink-0 rounded-nm-sm"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Open ${t.name}`}
                    >
                      <ExternalLinkIcon width="12" height="12" />
                    </a>
                  )}
                </div>

                {/* Row 2: Class/rank, or why the tracker isn't polled */}
                {health === "paused" || health === "paused-user" || health === "unlinked" ? (
                  <span
                    className={clsx(
                      "font-mono text-3xs uppercase tracking-wider ml-4.5",
                      health === "paused-user" ? "text-warn" : "text-danger"
                    )}
                  >
                    {health === "unlinked" ? getHealthLabel(health) : "⏸ Polling paused"}
                  </span>
                ) : (
                  <RedactedText
                    value={t.latestStats?.group ?? null}
                    color={t.color}
                    className="font-mono text-xs text-accent ml-4.5"
                  />
                )}

                {/* Row 3: Account age + join date */}
                {t.joinedAt ? (
                  <span className="font-mono text-xs text-tertiary ml-4.5">
                    {formatAccountAge(t.joinedAt)} · Joined {formatJoinedDate(t.joinedAt)}
                  </span>
                ) : (
                  <span className="font-mono text-xs text-tertiary ml-4.5">&nbsp;</span>
                )}
              </button>

              {/* Shutdown notice. Renders nothing unless the registry marks this
                  tracker defunct. Archiving from here removes the card, which is
                  the point: the grid only lists active trackers. */}
              <TrackerDefunctBanner registryEntry={entry} tracker={t} variant="compact" />
            </div>
          )
        })}

        {/* Draft tracker quicklink cards */}
        {selectedDraftTrackers.map((dt: TrackerRegistryEntry) => (
          <a
            key={`draft-${dt.slug}`}
            href={dt.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col justify-center gap-1 px-4 py-3 nm-interactive-inset bg-control-bg cursor-pointer text-left h-full rounded-nm-md"
            style={{ borderLeft: `3px dashed ${dt.color}` }}
          >
            <div className="flex items-center gap-2.5 w-full">
              <span
                className="w-2 h-2 rounded-full shrink-0 opacity-40"
                style={{ backgroundColor: dt.color }}
              />
              <span className="font-sans text-sm font-semibold text-secondary whitespace-nowrap flex-1 truncate">
                {dt.name}
              </span>
              <ExternalLinkIcon
                width="12"
                height="12"
                className="text-muted shrink-0"
                strokeWidth={2}
              />
            </div>
            <span className="timestamp ml-4.5">Stats tracking not yet supported</span>
          </a>
        ))}

        {/* Add quicklink button */}
        {draftTrackers.length > 0 && (
          <div className="relative" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen(!pickerOpen)}
              className="flex items-center justify-center gap-2 w-full h-full min-h-18 px-4 py-3 border-2 border-dashed border-border/50 text-muted hover:text-secondary hover:border-border transition-colors cursor-pointer rounded-nm-md"
            >
              <PlusIcon width="14" height="14" />
              <span className="font-mono text-xs">Add Quick Link</span>
            </button>

            {/* Draft tracker picker popover */}
            {pickerOpen && (
              <div className="absolute top-full left-0 mt-2 z-40 w-80 max-h-72 overflow-y-auto nm-raised bg-elevated p-3 flex flex-col gap-1 styled-scrollbar rounded-nm-md">
                <Notice
                  variant="default"
                  box
                  message="These trackers don't have adapter support yet, so they are links only with no stats tracking."
                  showIcon={false}
                  className="mb-2"
                />
                {draftTrackers.map((dt: TrackerRegistryEntry) => (
                  <div key={dt.slug} className="flex items-center gap-2 px-1">
                    <Checkbox
                      checked={selectedDrafts.includes(dt.slug)}
                      onChange={() => toggleDraft(dt.slug)}
                    >
                      <span className="flex items-center gap-2">
                        <span className="color-dot" style={{ backgroundColor: dt.color }} />
                        <span className="text-sm text-secondary">{dt.name}</span>
                      </span>
                    </Checkbox>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export { TrackerOverviewGrid }
