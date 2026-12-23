@extends('layout')
@php $sections = App\Support\Faq::sections($items); $phone = $site->get('phone'); $wa = $site->get('whatsapp'); @endphp
@section('title', $site::label($list))
@section('description', $items->take(3)->map(fn ($f) => $f->t('title'))->join(' ') ?: $site->get('hero_text'))
@section('head')
    <h1>{{ $site::label($list) }}</h1>
    @if ($items->isNotEmpty() || $search !== '')
        <form class="find" role="search" data-faq-find>
            <input type="search" name="q" value="{{ $search }}" placeholder="{{ __('What do you want to know?') }}" aria-label="{{ __('Search the questions') }}" autocomplete="off">
            <button class="btn">{{ __('Search') }}</button>
        </form>
    @endif
@endsection
@section('content')
    @if ($items->isEmpty())
        <p class="none">{{ $search !== '' ? __('No question was found with these words.') : __('Nothing has been added here yet.') }} @if ($search !== '')<a href="{{ route('list', 'faq') }}">{{ __('See all questions') }}</a>@endif</p>
    @else
        <div class="faq @if ($sections->count() < 2) one @endif">
            @if ($sections->count() > 1)
                <nav class="topics" aria-label="{{ __('Topics') }}">
                    @foreach ($sections as $i => [$name, $of])<a href="#t-{{ $i + 1 }}">{{ $name ?? __('Other questions') }}<small>{{ App\Support\Local::digits($of->count()) }}</small></a>@endforeach
                </nav>
            @endif
            <div>
                @if ($search !== '')<p class="none">{{ __('Questions with “:words”', ['words' => $search]) }}. <a href="{{ route('list', 'faq') }}">{{ __('See all questions') }}</a></p>@endif
                <p class="none" data-faq-none hidden role="status">{{ __('No question was found with these words.') }}</p>
                @foreach ($sections as $i => [$name, $of])
                    <section id="t-{{ $i + 1 }}">
                        @if ($sections->count() > 1)<h2>{{ $name ?? __('Other questions') }}</h2>@endif
                        <div class="answers">
                            @foreach ($of as $faq)
                                <details id="q-{{ $faq->id }}">
                                    <summary>{{ $faq->t('title') }}</summary>
                                    <div class="prose">{!! App\Support\Html::show($faq->t('body')) !!}</div>
                                    <a class="only" href="#q-{{ $faq->id }}" data-copied="{{ __('Link copied') }}">{{ __('Link to this answer') }}</a>
                                </details>
                            @endforeach
                        </div>
                    </section>
                @endforeach
            </div>
        </div>
        @unless ($search !== '')<script type="application/ld+json">{!! App\Support\Faq::schema($items) !!}</script>@endunless
    @endif
    @if ($phone || $wa)
        <div class="asking">
            <p><b>{{ $site->get('ask_title') }}</b>{{ $site->get('ask_text') }}</p>
            @if ($phone)<a class="btn" href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a>@endif
            @if ($wa)<a class="btn line" href="https://wa.me/{{ $site::dial($wa) }}">{{ $site->get('ask_button') ?: 'WhatsApp' }}</a>@endif
        </div>
    @endif
@endsection
