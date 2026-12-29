@php
    use App\Support\Local;
    use App\Support\Media;
    $fees = $site->fees();
    $empty = array_filter(['gallery' => $photos->isEmpty(), 'reviews' => $reviews->isEmpty(), 'faq' => $faqs->isEmpty(), 'fees' => $fees->isEmpty(), 'stats' => true]);
    $all = $site->sections();
    $sections = array_diff_key(array_filter($all, fn ($s) => $s['show'] && (! isset($s['block']) || $s['block']->isLive())), $empty);
    // The gallery's pictures stand on the cards, one after another.
    $pictures = $photos->pluck('path')->map(fn ($path) => Media::url($path));
    $cover = $site->image('hero_image') ?? $pictures->first();
    $pick = fn (int $n) => $pictures->isEmpty() ? null : $pictures[$n % $pictures->count()];
@endphp
<div class="hero">
    @if ($cover)<img src="{{ $cover }}" alt="" fetchpriority="high">@endif
    <div>
        <h1>{{ $site->get('hero_title') }}</h1>
        <p>{{ $site->get('hero_text') }}</p>
        <p class="ways"><x-to name="hero_button" class="to" :href="route('page', 'admission')" :arrow="false"/><x-to name="hero_button_2" class="to" :href="route('page', 'e-prospectus')" :arrow="false"/></p>
    </div>
</div>
@if ($all['stats']['show'] && $stats->isNotEmpty())
    <section class="sec" data-part="stats"><dl class="wrap c4" aria-label="{{ $all['stats']['title'] }}">
        @foreach ($stats as [$number, $text])<div><dt>{{ $text }}</dt><dd>{{ $number }}</dd></div>@endforeach
    </dl></section>
@endif
@if ($doors)
    <section class="sec"><div class="wrap">
        <x-hd :title="$site->get('admission_title') ?: __('Admission')" :text="$site->get('admission_batch')"/>
        <div class="c3">
            @foreach ($doors as [$title, $text, $url])
                <a href="{{ $url }}">
                    @if ($pic = $pick($loop->iteration))<img src="{{ $pic }}" alt="" loading="lazy">@endif
                    <span><b>{{ $title }}</b><span class="to">{{ $text }}</span></span>
                </a>
            @endforeach
        </div>
    </div></section>
@endif
@foreach ($sections as $key => ['title' => $title])
    @isset($sections[$key]['block'])
        <section @class(['sec', 'own', 'signed' => $sections[$key]['block']->layout === 'banner', 'only-'.($sections[$key]['block']->place ?: 'all')]) data-part="{{ $key }}">@include('parts.block', ['block' => $sections[$key]['block']])</section>
        @continue
    @endisset
    @switch($key)
        @case('notices')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title" :text="$site->get('notices_text')"/>
                @include('parts.notices')
                <x-to name="notices_button" class="to" :href="route('list', 'notices')" :arrow="false"/>
            </div></section>
            @break
        @case('fees')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title" :text="$site->get('fees_text') ?: $site->get('fee_note')"/>
                <dl class="c4 sums">
                    @foreach ($fees as $fee)<div><dt>{{ $fee['text'] }}</dt><dd>{{ Local::money($fee['amount']) }}</dd></div>@endforeach
                    <div><dt>{{ __('Whole course') }}</dt><dd>{{ Local::money($fees->sum('amount')) }}</dd></div>
                </dl>
            </div></section>
            @break
        @case('resources')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title" :text="$site->get('resources_text')"/>
                <div class="c2">
                    @foreach ($site->resources() as $r)
                        <a href="{{ $r['url'] }}">
                            @if ($pic = $pick($loop->iteration + 3))<img src="{{ $pic }}" alt="" loading="lazy">@endif
                            <span><b>{{ $r['text'] }}</b><span class="to">{{ $r['note'] ?: __('Open') }}</span></span>
                        </a>
                    @endforeach
                </div>
                @if ($demo)
                    <div class="vd">
                        <x-video :id="$demo->video()" :href="$demo->link" :title="$demo->t('title')"/>
                        <div><h3>{{ $demo->t('title') }}</h3><p>{{ $demo->t('author') }}</p><a class="to" href="{{ route('list', 'practice-demos') }}">{{ $site::label(config('site.lists.demo')) }}</a></div>
                    </div>
                @endif
            </div></section>
            @if ($questionCount)
                <section class="sec" data-part="{{ $key }}"><div class="wrap">
                    <x-hd :title="__('Question bank')" :text="__('All :n question papers', ['n' => Local::digits($questionCount)])"/>
                    <div class="c4">@foreach ($questions as $category => $of)<a href="{{ route('list', ['question-bank', 'category' => $category]) }}"><span>{{ $of['label'] }}</span><b>{{ Local::digits($of['n']) }}</b></a>@endforeach</div>
                </div></section>
            @endif
            @break
        @case('principal')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title"/>
                <div @class(['qt', 'lone' => ! $image = $site->image('principal_image')])>
                    <div>
                        <blockquote>{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b><br>{{ __('Principal') }}</p>
                        <x-to name="principal_button" class="to" :href="route('page', 'principal')" :arrow="false"/>
                    </div>
                    @if ($image)<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                </div>
                @if ($about = $site->get('about_text'))<div class="beside-it"><x-to name="about_button" :href="route('about')" :arrow="false"/><p>{{ $about }}</p></div>@endif
            </div></section>
            @break
        @case('gallery')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title" :text="$site->get('gallery_text')"/>
                <div data-reel>
                    <div class="nw">@foreach ($photos->take(5) as $photo)<x-photo :photo="$photo" :album="$photo->album"/>@endforeach</div>
                    @if ($photos->count() > 5)<div class="more4">@foreach ($photos->skip(5) as $photo)<x-photo :photo="$photo" :album="$photo->album"/>@endforeach</div>@endif
                </div>
                <x-to name="gallery_button" class="to" :href="route('gallery')" :arrow="false"/>
                @include('parts.viewer')
            </div></section>
            @break
        @case('app')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">
                <x-hd :title="$title" :text="$site->get('app_text')"/>
                @if ($url = $site->get('app_url'))<x-to name="app_button" class="to" :href="$url" :arrow="false"/>@else<p>{{ __('Coming soon to the Play Store') }}</p>@endif
            </div></section>
            @break
        @case('reviews')
            <section class="sec" data-part="{{ $key }}"><div class="wrap">@include('parts.reviews', ['title' => $title])</div></section>
            @break
        @case('faq')
            <section class="sec sand" data-part="{{ $key }}"><div class="wrap">
                <div><h2>{{ $title }}</h2><x-under name="faq_text"/>
                    @if ($wa = $site->get('whatsapp'))<p class="ask">{{ $site->get('ask_text') }}</p><x-to name="ask_button" class="to" :href="'https://wa.me/'.$site::dial($wa)" :arrow="false"/>@endif
                </div>
                <div>@include('parts.answers')<a class="to" href="{{ route('list', 'faq') }}">{{ __('See all questions') }}</a></div>
            </div></section>
            @break
    @endswitch
@endforeach
