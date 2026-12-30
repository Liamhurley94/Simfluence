import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SpinnerComponent } from '../../../shared/spinner/spinner.component';

import { CreatorsService } from '../../../core/creators/creators.service';
import { CreatorProfileService } from '../../../core/creator-profile/creator-profile.service';
import { Creator, CreatorFilters, PagedCreators } from '../../../core/data/creator.types';

const EMPTY_PAGE: PagedCreators = { creators: [], total: 0, pageCount: 1, page: 0 };
const PAGE_SIZE = 20;

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-browse-creators-modal',
  standalone: true,
  imports: [FormsModule, DecimalPipe, IconComponent, SpinnerComponent],
  template: `
    <div
      class="fixed inset-0 z-40 flex items-center justify-center p-4 sf-fade-in"
      style="background: var(--color-overlay);"
      (click)="onBackdrop($event)"
      data-testid="browse-creators-backdrop"
    >
      <div
        class="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-lg overflow-hidden sf-modal-in"
        style="background: var(--color-bg-2); border: 1px solid var(--color-border);"
        (click)="$event.stopPropagation()"
        data-testid="browse-creators-modal"
      >
        <header
          class="flex items-center justify-between px-4 py-3 shrink-0"
          style="border-bottom: 1px solid var(--color-border);"
        >
          <div>
            <div class="text-sm font-bold" style="color: var(--color-text);">Browse creators</div>
            <div class="text-[10px]" style="color: var(--color-text-muted);">
              Filter and add to this campaign
            </div>
          </div>
          <button
            type="button"
            (click)="close.emit()"
            class="text-xs px-3 py-1 rounded cursor-pointer"
            style="background: transparent; border: 1px solid var(--color-border); color: var(--color-text-muted);"
            data-testid="browse-creators-close"
          >
            Done
          </button>
        </header>

        <div
          class="px-4 py-3 flex items-center gap-2 flex-wrap shrink-0"
          style="border-bottom: 1px solid var(--color-border);"
        >
          <input
            type="text"
            [ngModel]="search()"
            (ngModelChange)="onSearch($event)"
            placeholder="Search name, handle, bio…"
            class="sf-input flex-1 min-w-0"
            data-testid="browse-creators-search"
          />
          @if (campaignGenre) {
            <button
              type="button"
              (click)="toggleGenreFilter()"
              class="text-[10px] uppercase tracking-wider px-2 py-1.5 rounded cursor-pointer"
              [style.background]="genreActive() ? 'var(--color-sf-blue)' : 'var(--color-bg-3)'"
              style="color: var(--color-bg);"
              data-testid="browse-creators-genre-toggle"
            >
              {{ campaignGenre }}
              @if (genreActive()) { <app-icon name="check" [size]="10" class="ml-1 opacity-70" style="display:inline-block;vertical-align:middle;" /> }
            </button>
          }
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          @if (results.isLoading()) {
            <div class="flex justify-center py-8">
              <app-spinner label="Loading creators…" />
            </div>
          } @else if (results.value().total === 0) {
            <div class="text-xs py-8 text-center" style="color: var(--color-text-muted);" data-testid="browse-creators-empty">
              No creators match these filters.
            </div>
          } @else {
            <ul class="space-y-2">
              @for (c of results.value().creators; track c.id; let i = $index) {
                <li
                  class="flex items-center gap-3 p-2 rounded sf-appear cursor-pointer"
                  style="background: var(--color-bg-3);"
                  [style.animation-delay.ms]="(i < 12 ? i : 12) * 30"
                  (click)="openProfile(c)"
                  [attr.data-testid]="'browse-creator-' + c.id"
                >
                  <div
                    class="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                    [style.background]="c.color"
                    style="color: var(--color-bg);"
                  >
                    {{ initialsOf(c.name) }}
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs font-semibold truncate" style="color: var(--color-text);">{{ c.name }}</div>
                    <div class="text-[10px] truncate" style="color: var(--color-text-muted);">
                      {{ '@' + (c.handle || '—') }} · {{ c.platform }}
                      @if (c.ytStats; as yt) {
                        · {{ browseSubsLabel(yt.subscriberCount) }} subs
                      } @else if (c.twitchStats; as tw) {
                        · {{ tw.avgCcv | number: '1.0-0' }} avg viewers
                      }
                    </div>
                  </div>
                  <div class="text-[10px] flex items-center gap-2 shrink-0" style="color: var(--color-text-muted);">
                    <span>CPI <strong style="color: var(--color-sf-gold);">{{ c.cpi }}</strong></span>
                    @if (c.gfi !== null) {
                      <span>GFI <strong style="color: var(--color-sf-green);">{{ c.gfi }}</strong></span>
                    } @else {
                      <span>GFI <strong style="color: var(--color-text-muted);">—</strong></span>
                    }
                  </div>
                  @if (existingCreatorIds.has(c.id)) {
                    <span
                      class="text-[10px] uppercase tracking-wider px-2 py-1 rounded shrink-0"
                      style="background: var(--color-bg-2); color: var(--color-text-muted);"
                      data-testid="browse-creator-added"
                    >
                      Added
                    </span>
                  } @else {
                    <button
                      type="button"
                      (click)="onAdd(c.id); $event.stopPropagation()"
                      [disabled]="addingIds().has(c.id)"
                      class="text-[10px] uppercase tracking-wider px-3 py-1 rounded shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      style="background: var(--color-sf-blue); color: var(--color-bg);"
                      [attr.data-testid]="'browse-creator-add-' + c.id"
                    >
                      {{ addingIds().has(c.id) ? 'Adding…' : 'Add' }}
                    </button>
                  }
                </li>
              }
            </ul>
          }
        </div>

        <footer
          class="px-4 py-3 flex items-center justify-between text-xs"
          style="border-top: 1px solid var(--color-border); color: var(--color-text-muted);"
        >
          <div data-testid="browse-creators-count">
            {{ results.value().total | number }} creators
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="prev()"
              [disabled]="page() === 0"
              class="text-[10px] uppercase tracking-wider px-2 py-1 rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              style="background: transparent; border: 1px solid var(--color-border); color: var(--color-text-muted);"
              data-testid="browse-creators-prev"
            >
              Prev
            </button>
            <span class="text-[10px]" data-testid="browse-creators-page">
              {{ page() + 1 }} / {{ results.value().pageCount }}
            </span>
            <button
              type="button"
              (click)="next()"
              [disabled]="page() + 1 >= results.value().pageCount"
              class="text-[10px] uppercase tracking-wider px-2 py-1 rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              style="background: transparent; border: 1px solid var(--color-border); color: var(--color-text-muted);"
              data-testid="browse-creators-next"
            >
              Next
            </button>
          </div>
        </footer>
      </div>
    </div>
  `,
})
export class BrowseCreatorsModalComponent {
  private creatorsSvc = inject(CreatorsService);
  private profile = inject(CreatorProfileService);

  /** Genre filter is preset to this on open; can be toggled off. */
  @Input() campaignGenre: string | null = null;

  /** Already-added creator IDs — rendered as "Added" instead of an Add button. */
  @Input() existingCreatorIds: Set<number> = new Set();

  @Output() close = new EventEmitter<void>();
  @Output() add = new EventEmitter<number>();

  protected readonly search = signal('');
  protected readonly page = signal(0);
  protected readonly addingIds = signal<Set<number>>(new Set());

  // Genre toggle state — defaults to "on" when a campaign genre is provided.
  // User can clear it to browse across genres without losing the toggle option.
  protected readonly genreFilterEnabled = signal(true);
  protected readonly genreActive = computed(
    () => this.genreFilterEnabled() && !!this.campaignGenre,
  );

  private debounceTimer: number | null = null;

  protected readonly results = resource<PagedCreators, { filters: CreatorFilters; page: number }>({
    params: () => ({
      filters: {
        genre: this.genreActive() ? (this.campaignGenre ?? undefined) : undefined,
        search: this.search().trim() || undefined,
      },
      page: this.page(),
    }),
    loader: ({ params }) =>
      this.creatorsSvc.list(params.filters, 'cpi', params.page, PAGE_SIZE),
    defaultValue: EMPTY_PAGE,
  });

  onSearch(s: string): void {
    // Debounce typed input — avoid hammering PostgREST on every keystroke.
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.search.set(s);
      this.page.set(0);
    }, 250) as unknown as number;
  }

  toggleGenreFilter(): void {
    this.genreFilterEnabled.update((v) => !v);
    this.page.set(0);
  }

  prev(): void {
    this.page.update((p) => Math.max(0, p - 1));
  }

  next(): void {
    this.page.update((p) => p + 1);
  }

  async onAdd(creatorId: number): Promise<void> {
    this.addingIds.update((set) => new Set(set).add(creatorId));
    this.add.emit(creatorId);
    // Parent owns the actual add; we just clear the spinner once the
    // existingCreatorIds set updates (next render). For robustness we also
    // clear after a short window.
    setTimeout(() => {
      this.addingIds.update((set) => {
        const next = new Set(set);
        next.delete(creatorId);
        return next;
      });
    }, 1500);
  }

  // Rows here already hold a full Creator, so open() paints the header
  // instantly rather than showing openById()'s skeleton. The profile modal is
  // z-50 over this modal's z-40, so it stacks above and its backdrop click
  // closes only the profile, leaving Browse open underneath.
  openProfile(creator: Creator): void {
    this.profile.open(creator);
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close.emit();
    }
  }

  protected initialsOf(name: string): string {
    return (name || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase();
  }

  protected browseSubsLabel(n: number): string {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return Math.round(n / 1_000) + 'K';
    return String(n);
  }
}
