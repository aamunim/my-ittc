@php
    use App\Support\Local;
    $fees = $site->fees();
    $whole = Local::money($fees->sum('amount'));
    $sections = array_filter($site->sections(), fn ($s) => $s['show'] && (! isset($s['block']) || $s['block']->isLive()));
    // What the site knows by itself, where staff have not written a number or a text of their own.
    $known = [
        'batch' => [$site->get('admission_batch'), $site->get('admission_title')],
        'fee' => $fees->isNotEmpty() ? [$whole, __('Fee for the whole course')] : [null, null],
        'rating' => $reviewCount ? [__(':n rating', ['n' => $rating]), trans_choice('From :count trainee review|From :count trainee reviews', $reviewCount, ['count' => Local::digits($reviewCount)])] : [null, null],
    ];
    $stats = collect($site->rows('stats_rows'))->map(fn ($r) => filled($r['number']) ? [$r['number'], $r['text']] : [$known[$r['from']][0] ?? null, $r['text'] ?: ($known[$r['from']][1] ?? null)])->filter(fn ($s) => filled($s[0]));
    $news = $news->isEmpty() ? $notices->take(2) : $news;
    $empty = array_filter(['gallery' => $photos->isEmpty(), 'reviews' => $reviews->isEmpty(), 'faq' => $faqs->isEmpty()]);
    $sections = array_diff_key($sections, $empty);
    $looks = [];
    foreach ($sections as $key => $of) {
        $looks[$key] = isset($of['block']) ? ['look' => null, 'head' => true, 'ground' => $of['block']->ground ?: 'auto', 'gap' => $of['block']->gap ?: 'middle', 'place' => $of['block']->place ?: 'all'] : $site->dress($key);
    }
    // Fees and classroom help share a row when they are next to each other and look alike.
    $keys = array_keys(array_diff_key($sections, ['stats' => 0]));
    $around = fn ($key) => array_intersect_key($looks[$key] ?? [], ['ground' => 0, 'gap' => 0, 'place' => 0]);
    $pair = in_array('fees', $keys) && in_array('resources', $keys) && abs(array_search('fees', $keys) - array_search('resources', $keys)) === 1 && $around('fees') === $around('resources');
    $second = $pair ? $keys[max(array_search('fees', $keys), array_search('resources', $keys))] : null;
    // Those left to themselves take turns: never the colour of the one before.
    $ground = 'white';
    foreach ($keys as $key) {
        if ($key !== $second) {
            $ground = $looks[$key]['ground'] = $looks[$key]['ground'] === 'auto' ? ($ground === 'cream' ? 'white' : 'cream') : $looks[$key]['ground'];
        }
    }
    $around = fn ($key) => "g-{$looks[$key]['ground']} gap-{$looks[$key]['gap']} only-{$looks[$key]['place']}";
    $inside = fn ($key) => "v-{$looks[$key]['look']}".($looks[$key]['head'] ? '' : ' nohead');
@endphp
@if ($news->isNotEmpty())
    <div class="news" role="region" aria-label="{{ __('Latest news') }}"><div class="wrap">
        <b><i></i>{{ __('Latest news') }}</b>
        <ul>
            @foreach ($news as $item)
                <li @class(['on' => $loop->first])><{!! $item->href() ? 'a href="'.e($item->href()).'"' : 'span' !!}><time datetime="{{ $item->published_on->toDateString() }}">{{ Local::shortDate($item->published_on) }}</time>{{ $item->t('title') }}</{{ $item->href() ? 'a' : 'span' }}></li>
            @endforeach
        </ul>
        @if ($news->count() > 1)
            <div class="flip" hidden>
                <button type="button" data-flip="-1" aria-label="{{ __('Previous news') }}"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
                <span aria-hidden="true"><i>{{ Local::digits(1) }}</i> / {{ Local::digits($news->count()) }}</span>
                <button type="button" data-flip="1" aria-label="{{ __('Next news') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
            </div>
        @endif
    </div></div>
@endif
@include('parts.slider')
@if (isset($sections['stats']) && $stats->isNotEmpty())
    <div class="numbers {{ $around('stats') }}" data-part="stats"><dl class="wrap stats {{ $inside('stats') }}" aria-label="{{ $sections['stats']['title'] }}">
        @foreach ($stats as [$number, $text])<div><dt>{{ $text }}</dt><dd>{{ $number }}</dd></div>@endforeach
    </dl></div>
@endif
@foreach ($sections as $key => ['title' => $title])
    @continue($key === $second || $key === 'stats')
    @isset($sections[$key]['block'])
        <section @class(['sec', 'own', 'signed' => $sections[$key]['block']->layout === 'banner', $around($key)]) data-part="{{ $key }}">@include('parts.block', ['block' => $sections[$key]['block']])</section>
        @continue
    @endisset
    @switch($key)
        @case('notices')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap {{ $inside($key) }}">
                @php $asked = $questionCount && $looks[$key]['look'] === 'three'; @endphp
                @if ($looks[$key]['look'] === 'list')
                    <div class="slider-top"><h2>{{ $title }}</h2><x-to name="notices_button" class="end" :href="route('list', 'notices')"/><x-under name="notices_text"/></div>
                    <div class="box">@include('parts.notices')</div>
                @else
                @if ($glance = $site->get('glance_title'))<h2>{{ $glance }}</h2>@endif
                <div @class(['glance', 'two' => ! $asked])>
                    <div class="box navy">
                        <p class="kick">{{ $site->get('admission_batch') ?: __('Admission') }}</p>
                        <h3>{{ $site->get('admission_title') }}</h3>
                        <p>{{ $site->get('fee_note') }}</p>
                        <x-to name="glance_button" class="btn gold" :href="route('contact')" :arrow="false"/>
                    </div>
                    <div class="box">
                        <h3><i class="arch blue"><svg class="i" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg></i>{{ $title }}</h3>
                        <x-under name="notices_text"/>
                        @include('parts.notices')
                        <x-to name="notices_button" class="end" :href="route('list', 'notices')"/>
                    </div>
                    @if ($asked)
                        <div class="box">
                            <h3><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M4 5h7v15H4zM13 5h7v15h-7z"/></svg></i>{{ __('Question bank') }}</h3>
                            <ul class="rows">
                                @foreach ($questions as $category => $of)<li><a href="{{ route('list', ['question-bank', 'category' => $category]) }}">{{ $of['label'] }}</a><em>{{ __(':n papers', ['n' => Local::digits($of['n'])]) }}</em></li>@endforeach
                            </ul>
                            <a class="end" href="{{ route('list', 'question-bank') }}">{{ __('All :n question papers', ['n' => Local::digits($questionCount)]) }} <x-arrow/></a>
                        </div>
                    @endif
                </div>
                @endif
            </div></section>
            @break
        @case('fees')
        @case('resources')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}{{ $pair ? " $second" : '' }}"><div @class(['wrap', 'duo' => $pair, 'turned' => $pair && $key === 'resources'])>
                @if ($pair || $key === 'fees')
                    <div class="{{ $inside('fees') }}">
                        <h2>{{ $sections['fees']['title'] }}</h2>
                        <x-under name="fees_text"/>
                        @if ($looks['fees']['look'] === 'table')
                            <div class="box sums">
                                <dl>@foreach ($fees as $fee)<div><dt>{{ $fee['text'] }}</dt><dd>{{ Local::money($fee['amount']) }}</dd></div>@endforeach<div class="sum"><dt>{{ __('Whole course') }}</dt><dd>{{ $whole }}</dd></div></dl>
                                <p>{{ $site->get('fee_note') }}</p>
                            </div>
                        @elseif ($looks['fees']['look'] === 'cards')
                            <div class="steps">
                                @foreach ($fees as $fee)<div class="box"><p>{{ $fee['text'] }}</p><b>{{ Local::money($fee['amount']) }}</b></div>@endforeach
                                <div class="box navy"><p>{{ __('Whole course') }}</p><b>{{ $whole }}</b></div>
                            </div>
                            @if ($site->get('fee_note'))<p class="after">{{ $site->get('fee_note') }}</p>@endif
                        @else
                            <div class="box navy cost" style="--n:{{ min(4, max(1, $fees->count())) }};--p:{{ $fees->count() === 4 ? 2 : min(3, max(1, $fees->count())) }}">
                                <p>{{ __('Whole course') }}</p>
                                <b>{{ $whole }}</b>
                                <div class="split-bar" aria-hidden="true">@foreach ($fees as $fee)<i style="flex:{{ $fee['amount'] }}"></i>@endforeach</div>
                                <ul>
                                    @foreach ($fees as $fee)<li>{{ $fee['text'] }}<b>{{ Local::money($fee['amount']) }}</b></li>@endforeach
                                </ul>
                                <p>{{ $site->get('fee_note') }}</p>
                            </div>
                        @endif
                    </div>
                @endif
                @if ($pair || $key === 'resources')
                    <div class="{{ $inside('resources') }}">
                        <h2>{{ $sections['resources']['title'] }}</h2>
                        <x-under name="resources_text"/>
                        <div @class(['help', 'box' => $looks['resources']['look'] === 'list'])>
                            @foreach ($site->resources() as $r)<a href="{{ $r['url'] }}">@if ($r['icon'])<i class="arch"><x-icon :name="$r['icon']"/></i>@endif<span>{{ $r['text'] }}@if ($r['note'] && $looks['resources']['look'] === 'cards')<small>{{ $r['note'] }}</small>@endif</span></a>@endforeach
                        </div>
                    </div>
                @endif
            </div></section>
            @break
        @case('principal')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap lead-row {{ $inside($key) }}">
                @if ($looks[$key]['look'] !== 'quote')
                    <div>
                        <h2>{{ $site->get('name') }}</h2>
                        <p>{{ $site->get('about_text') }}</p>
                        <x-to name="about_button" class="btn" :href="route('about')"/>
                    </div>
                @endif
                <div class="box navy head-of">
                    @if ($image = $site->image('principal_image'))<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                    <div>
                        <p class="kick">{{ $title }}</p>
                        <blockquote>“{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b>{{ __('Principal') }}</p>
                        <x-to name="principal_button" class="end" :href="route('page', 'principal')"/>
                    </div>
                </div>
            </div></section>
            @break
        @case('gallery')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap {{ $inside($key) }}">
                @include('parts.campus', ['title' => $title])
            </div></section>
            @break
        @case('app')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap {{ $inside($key) }}"><div class="box navy app">@include('parts.app', ['title' => $title])</div></div></section>
            @break
        @case('reviews')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap reviews {{ $inside($key) }}">@include('parts.reviews', ['title' => $title])</div></section>
            @break
        @case('faq')
            <section class="sec {{ $around($key) }}" data-part="{{ $key }}"><div class="wrap thin {{ $inside($key) }}">
                <div class="heads"><h2>{{ $title }}</h2><x-under name="faq_text"/></div>
                @include('parts.answers')
                <p class="allfaq"><a class="end" href="{{ route('list', 'faq') }}">{{ __('See all questions') }} <x-arrow/></a></p>
                @if ($wa = $site->get('whatsapp'))
                    <div class="box more"><p><b>{{ $site->get('ask_title') }}</b>{{ $site->get('ask_text') }}</p><x-to name="ask_button" class="btn" :href="'https://wa.me/'.$site::dial($wa)" :arrow="false"/></div>
                @endif
            </div></section>
            @break
    @endswitch
@endforeach
