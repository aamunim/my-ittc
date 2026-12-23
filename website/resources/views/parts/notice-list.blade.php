<ul class="notes">
    @foreach ($notices as $n)
        <li>
            <time datetime="{{ $n->published_on->toDateString() }}"><b>{{ App\Support\Local::digits($n->published_on->day) }}</b>{{ $n->published_on->locale(app()->getLocale())->isoFormat('MMM') }}<small>{{ App\Support\Local::digits($n->published_on->year) }}</small></time>
            <div>
                <a href="{{ $n->href() }}">{{ $n->t('title') }}</a>
                <p>
                    @if ($n->is_urgent)<em class="hot">{{ __('Urgent') }}</em>@endif
                    @if ($n->isNew())<em class="new">{{ __('New') }}</em>@endif
                    @if ($n->is_pinned)<em>{{ __('On top') }}</em>@endif
                    @if ($n->t('category')){{ $n->t('category') }}@endif
                    @if ($n->memo)<span>{{ __('Memo no. :no', ['no' => $n->memo]) }}</span>@endif
                </p>
            </div>
            @if ($n->file || $n->files)<i><x-icon name="file"/>PDF</i>@endif
        </li>
    @endforeach
</ul>
