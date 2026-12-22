@extends('learn.layout')
@section('title', $material->t('title'))
@php
    $m = $material; $kd = App\Models\Learn\Material::KINDS[$m->kind];
    $src = route('learn.material.file', $m->id); $get = route('learn.material.file', [$m->id, 'download' => 1]);
    $may = $m->is_downloadable || $me->isTeacher();
@endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.materials'), 'label' => __('Course materials')])
    <h1>{{ $m->t('title') }}</h1>
    <p class="sub">{{ collect([$m->subject->t('name'), __($kd[2]), $m->about()])->filter()->join(', ') }}</p>
    <div class="row acts top0">
        @if ($may && ($m->file || $m->source))<a class="btn line" href="{{ $get }}"><x-icon name="down"/>{{ __('Download') }}</a>@endif
        @if ($mine)<form method="post" action="{{ route('learn.material.star', $m->id) }}">@csrf<input type="hidden" name="on" value="{{ $mine->is_starred ? 0 : 1 }}"><button class="btn line"><x-icon name="star"/>{{ $mine->is_starred ? __('Saved') : __('Save for later') }}</button></form>@endif
        @if ($adds)<a class="btn line" href="{{ route('learn.material.edit', [$m->subject_id, $m->id]) }}">{{ __('Change') }}</a>@endif
    </div>
    @if ($m->kind === 'note')
        <article class="paper prose">{{ App\Support\Learn::text($m->body) }}</article>
    @elseif ($m->kind === 'link')
        <p><a class="btn blue" href="{{ $m->link }}" target="_blank" rel="noopener noreferrer">{{ __('Open :site', ['site' => $m->about()]) }}</a></p>
    @elseif ($m->kind === 'audio')
        <audio class="aud" controls preload="metadata" src="{{ $src }}" @unless ($may) controlslist="nodownload" @endunless></audio>
    @elseif ($m->kind === 'picture')
        <img class="pic" src="{{ $src }}" alt="{{ $m->t('title') }}">
    @elseif ($m->file)
        @include('learn.parts.viewer', ['src' => $src, 'place' => "m$m->id"])
    @else
        <p>{{ $may ? __('This file cannot be read here. Please download it and open it with its own app.') : __('This file cannot be read here yet. The college will add its PDF.') }}</p>
    @endif
@endsection
