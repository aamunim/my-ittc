@extends('staff.layout')
@section('title', $spec['label'])
@section('content')
    <div class="title">
        <h1>{{ $spec['label'] }}</h1>
        @if ($kind === 'review')<a class="btn line" href="{{ route('staff.reviews.import') }}">{{ __('Get from YouTube') }}</a>@endif
        @if (in_array($kind, ['trainee', 'alumni']))<a class="btn line" href="{{ route('staff.people.import', $kind) }}">{{ __('Get from Excel') }}</a>@endif
        @if ($kind === 'faq')<a class="btn line" href="{{ route('staff.faq.import') }}">{{ __('Add many at once') }}</a>@endif
        <a class="btn blue" href="{{ route('staff.records.create', $kind) }}"><x-icon name="plus"/>{{ __('New: :one', ['one' => $spec['one']]) }}</a>
    </div>
    @if ($kind === 'slide')<p class="hint">{{ __('In the Gold and Black designs these are the large picture of the home page, up to ten, in the order you number them. A slide without a picture has the large picture of the settings. With no slides, the texts of the settings are shown over the newest gallery photos.') }} <a href="{{ route('staff.section', 'slider') }}">{{ __('Change the design and movement of the slider') }}</a></p>@endif
    @if ($kind === 'news')<p class="hint">{{ __('In the Gold design these take turns in the thin line below the menu of the home page. With no news here, the two newest notices are shown. In the Black design the first of them stands beside the logo.') }}</p>@endif
    @if ($kind === 'notice')<p class="hint">{{ __('Each notice has its own page, with its PDF on it.') }} <a href="{{ route('staff.section', 'kinds') }}">{{ __('Change the kinds of notices') }}</a></p>@endif
    <div class="bar">
        <nav class="tabs" aria-label="{{ __('Which to show') }}">
            @foreach ($shows as $key => [$label, $count])
                <a href="{{ route('staff.records.index', array_filter([$kind, 'show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} {{ App\Support\Local::digits($count) }}</a>
            @endforeach
        </nav>
        <form class="find" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $search }}" placeholder="{{ __('Search by :title', ['title' => $spec['title'] === 'name' ? __('Name') : __('Title')]) }}" aria-label="{{ __('Search') }}">
        </form>
    </div>
    @if ($records->isEmpty())
        <p>{{ match (true) { $search !== '' => __('Nothing found with this name.'), $show !== '' => __('There is none like this.'), default => __('Nothing has been added yet.') } }}</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.records.bulk', $kind) }}">@csrf</form>
        <label class="check all"><input type="checkbox" data-all autocomplete="off"> {{ __('Select all on this page') }}</label>
        <ul class="records box">
            @foreach ($records as $r)
                @php
                    $title = $r->t($spec['title']);
                    $picture = $r->image ?? $r->photo ?? $r->cover?->path;
                    $picture = $picture ? App\Support\Media::url($picture) : (($video = App\Support\Video::id($r->link)) ? "https://i.ytimg.com/vi/$video/mqdefault.jpg" : null);
                @endphp
                <li>
                    <input type="checkbox" form="bulk" name="ids[]" value="{{ $r->id }}" aria-label="{{ __('Select :title', ['title' => $title]) }}" autocomplete="off">
                    @if (array_intersect(['image', 'photo', 'link'], $spec['fields']) && $kind !== 'news' || $kind === 'album')
                        <span class="pic">@if ($picture)<img src="{{ $picture }}" alt="" loading="lazy">@else<x-icon :name="App\Support\Panel::icon($kind)"/>@endif</span>
                    @endif
                    <div class="grow">
                        <a href="{{ route('staff.records.edit', [$kind, $r->id]) }}">{{ $title }}</a>
                        <small>{{ collect([
                            $r->published_on || $r->held_on ? App\Support\Local::date($r->published_on ?? $r->held_on) : null,
                            $kind === 'album' ? trans_choice(':photoscount photo|:photoscount photos', $r->photos_count, ['photoscount' => App\Support\Local::digits($r->photos_count)]) : null,
                            $r->position && in_array($kind, ['news', 'slide']) ? __('Order :position', ['position' => App\Support\Local::digits($r->position)]) : null, $r->t('category'), $r->session, $r->rating ? __('Rating :rating', ['rating' => App\Support\Local::digits($r->rating)]) : null,
                            $r->memo, $r->in_news ? __('In Latest news') : null, $kind === 'notice' ? trans_choice('read :n time|read :n times', $n = (int) ($reads["/notices/$r->id"] ?? 0), ['n' => App\Support\Local::digits($n)]) : null,
                            $r->is_urgent ? __('Urgent') : null, $r->is_pinned ? __('On top') : null, $r->ends_on ? __('until :endson', ['endson' => App\Support\Local::date($r->ends_on)]) : null,
                        ])->filter()->join(', ') }}</small>
                        <em class="off">{{ __('Not on the site') }}</em>
                        @if ($r->published_on?->isFuture())<em>{{ __('Its day has not come') }}</em>@elseif ($r->ends_on?->lt(today()))<em>{{ __('Past') }}</em>@elseif ($kind === 'notice')<em class="live">{{ __('On the site') }}</em>@endif
                        @if (App\Support\Panel::lacksEnglish($r, $spec))<em class="en">{{ __('No English') }}</em>@endif
                    </div>
                    <label class="switch"><input type="checkbox" role="switch" data-show="{{ $r->id }}" autocomplete="off" @checked($r->is_published)><span class="sr">{{ __(':title: show on the site', ['title' => $title]) }}</span></label>
                    <a class="btn line small" href="{{ route('staff.records.edit', [$kind, $r->id]) }}" aria-label="{{ __('Change :title', ['title' => $title]) }}">{{ __('Change') }}</a>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk" name="do" value="on">{{ __('On') }}</button>
            <button class="btn small" form="bulk" name="do" value="off">{{ __('Close') }}</button>
            <button class="btn small" form="bulk" name="do" value="delete">{{ __('To trash') }}</button>
        </div>
        {{ $records->links('parts.pages') }}
    @endif
@endsection
