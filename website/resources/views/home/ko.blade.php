<div class="wrap hero">
    <div class="intro">
        <h1>{{ $site->get('hero_title') }}</h1>
        <div>
            <p>{{ $site->get('hero_text') }}</p>
            <a class="go" href="{{ route('about') }}">{{ __('About the college') }} <x-arrow/></a>
        </div>
    </div>
    <div class="beam"></div>
    <div class="pillars">
        <div class="cut">
            @if ($image = $site->image('hero_image'))
                <img src="{{ $image }}" alt="{{ __('The college campus') }}" fetchpriority="high">
            @endif
        </div>
        <a class="red" href="{{ route('page', 'admission') }}">
            <b @class(['long' => mb_strlen($site->get('admission_title')) > 26])>{{ $site->get('admission_title') }}</b>
            <span>{{ $site->get('admission_batch') }}</span>
            <strong>{{ __('How to apply') }} <x-arrow/></strong>
        </a>
    </div>
    <p class="facts">
        <span>{{ __('National University code') }} <b>{{ App\Support\Local::digits($site->get('nu_code')) }}</b></span>
        <span>EIIN <b>{{ App\Support\Local::digits($site->get('eiin')) }}</b></span>
        @if ($phone = $site->get('phone'))<span>{{ __('Admission phone') }} <a href="tel:+{{ $site::dial($phone) }}"><b>{{ $phone }}</b></a></span>@endif
    </p>
</div>
<div class="wrap flow">
    @foreach ($site->sections() as $key => $section)
        @continue(! $section['show'])
        @switch($key)
            @case('notices')
                <section class="half">
                    <h2>{{ $section['title'] }}</h2>
                    @include('parts.notices')
                    <a class="go" href="{{ route('list', 'notices') }}">{{ __('All notices') }} <x-arrow/></a>
                </section>
                @break
            @case('fees')
                <section class="half">@include('parts.fees', ['title' => $section['title']])</section>
                @break
            @case('resources')
                <section>
                    <h2>{{ $section['title'] }}</h2>
                    <div class="shelf">
                        <a href="{{ route('list', 'lesson-plans') }}"><b>{{ __('Model lesson plans') }}</b>{{ __('Arranged by subject') }} <x-arrow/></a>
                        <a href="{{ route('list', 'teaching-aids') }}"><b>{{ __('Teaching aids') }}</b>{{ __('Pictures and how to make them') }} <x-arrow/></a>
                        <a href="{{ route('list', 'practice-demos') }}"><b>{{ __('Practice teaching videos') }}</b>{{ __('Demo classes by trainees') }} <x-arrow/></a>
                        <a href="{{ route('list', 'question-bank') }}"><b>{{ __('Question bank') }}</b>{{ __('B.Ed. questions of past years') }} <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('principal')
                <section class="band">
                    @if ($image = $site->image('principal_image'))<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                    <div>
                        <blockquote>“{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b>{{ __('Principal') }}</p>
                        <a class="go" href="{{ route('page', 'principal') }}">{{ $section['title'] }} <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('gallery')
                @if ($photos->isNotEmpty())
                    <section>
                        <h2>{{ $section['title'] }}</h2>
                        <a class="mosaic n{{ $photos->count() }}" href="{{ route('gallery') }}">
                            @foreach ($photos as $photo)<img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $photo->t('caption') ?? __('Photo of the college') }}" loading="lazy">@endforeach
                        </a>
                        <a class="go" href="{{ route('gallery') }}">{{ __('All photos') }} <x-arrow/></a>
                    </section>
                @endif
                @break
            @case('app')
                <section class="half card blue">@include('parts.app')</section>
                @break
            @case('reviews')
                @if ($reviewCount)
                    <section class="half card pale">
                        <h2>{{ __(':n rating', ['n' => $rating]) }}</h2>
                        <p>{{ trans_choice('From :count trainee review|From :count trainee reviews', $reviewCount, ['count' => App\Support\Local::digits($reviewCount)]) }}. {{ __('Hear it in their own words.') }}</p>
                        <a class="end" href="{{ route('people', 'reviews') }}">{{ __('See the reviews') }} <x-arrow/></a>
                    </section>
                @endif
                @break
        @endswitch
    @endforeach
</div>
