@if ($notices->isEmpty())
    <p class="none">{{ __('There are no notices now.') }}</p>
@else
    <ul class="rows">
        @foreach ($notices as $notice)
            <li>
                <time datetime="{{ $notice->published_on->toDateString() }}">{{ App\Support\Local::shortDate($notice->published_on) }}</time>
                <a href="{{ $notice->href() }}">{{ $notice->t('title') }}</a>
                @if ($notice->is_urgent)<em class="hot">{{ __('Urgent') }}</em>@elseif ($notice->isNew())<em class="new">{{ __('New') }}</em>@elseif ($notice->file)<em>PDF</em>@endif
            </li>
        @endforeach
    </ul>
@endif
