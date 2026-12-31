import { BrandFilter } from '../brand-filter'
import { BrandTabs } from '../brand-tabs'
import { FacetFilter } from '../facet-filter'
import { SearchTag } from '../search-tag'
import { SortSelect } from '../sort-select'

const CONTROL =
  'h-[32px] text-base font-medium shadow-none hover:bg-foreground/4 aria-expanded:bg-foreground/4 dark:hover:bg-foreground/4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'

export default function Toolbar() {
  return (
    <header
      className="bg-background sticky top-0 z-40 flex h-(--header) flex-col-reverse justify-center gap-x-[8px] px-[5px] lg:flex-row lg:items-center"
      data-slot="toolbar">
      <BrandTabs className="min-w-0 lg:flex-1" />

      <div className="flex shrink-0 items-center max-lg:justify-between">
        <SearchTag className={CONTROL} />
        <SortSelect className={CONTROL} />
        <FacetFilter className={CONTROL} />
        <BrandFilter className={CONTROL} />
      </div>
    </header>
  )
}
