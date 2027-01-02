import { BrandFilter } from '../brand-filter'
import { FacetFilter } from '../facet-filter'
import { SearchTag } from '../search-tag'
import { ShowTabs } from '../show-tabs'
import { SortSelect } from '../sort-select'
import { Menu } from '../ui/popover'

const CONTROL =
  'h-[32px] max-sm:px-2 max-sm:has-[>svg]:px-2 text-base font-medium shadow-none hover:bg-foreground/4 aria-expanded:bg-foreground/4 dark:hover:bg-foreground/4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'

export default function Toolbar() {
  return (
    <header
      className="bg-background sticky top-0 z-40 flex h-(--header) items-center justify-between px-[5px]"
      data-slot="toolbar">
      <div className="flex min-w-0 items-center lg:gap-[6px]">
        <ShowTabs />
        <BrandFilter className={CONTROL} />
      </div>

      <div className="flex shrink-0 items-center">
        <SearchTag className={CONTROL} />
        <SortSelect className={CONTROL} />
        <FacetFilter className={CONTROL} />
      </div>

      <Menu />
    </header>
  )
}
