@extends('layout')
@section('title', $page->t('title'))
@section('description', App\Support\Html::excerpt($page->t('body')))
@section('head')
    <h1>{{ $page->t('title') }}</h1>
@endsection
@section('content')
    @if ($page->slug === 'admission')
        <div class="admission">
            <p class="lead">{{ $site->get('admission_title') }}{{ $site->get('admission_batch') ? ', '.$site->get('admission_batch') : '' }}</p>
            @include('parts.fees', ['title' => __('Course fees')])
        </div>
    @endif
    @if ($page->slug === 'principal' && ($image = $site->image('principal_image')))
        <img class="portrait" src="{{ $image }}" alt="{{ $site->get('principal_name') }}">
    @endif
    <div class="prose">{!! App\Support\Html::show($page->t('body')) !!}</div>
    @if ($page->slug === 'admission')
        <p class="calls">
            @if ($phone = $site->get('phone'))<a class="btn" href="tel:+{{ $site::dial($phone) }}">{{ __('Phone') }}: {{ $phone }}</a>@endif
            @if ($wa = $site->get('whatsapp'))<a class="btn line" href="https://wa.me/{{ $site::dial($wa) }}">WhatsApp</a>@endif
        </p>
    @endif
@endsection
