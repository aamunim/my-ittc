@unless ($m->is_published)<em class="tag">{{ __('Hidden') }}</em>@endunless @if ($m->source && ! $m->file)<em class="tag y">{{ __('No PDF copy: it cannot be read on the page') }}</em>@endif
