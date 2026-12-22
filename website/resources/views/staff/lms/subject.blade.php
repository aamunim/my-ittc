@extends('staff.layout')
@section('title', 'LMS: '.$subject->t('name'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>
    <div class="title"><h1>{{ $subject->t('name') }}</h1><a class="btn line" href="{{ route('staff.lms.material', ['subject' => $subject->id]) }}">{{ __('Add material') }}</a><a class="btn blue" href="{{ route('staff.lms.lesson', $subject) }}"><x-icon name="plus"/>{{ __('Add a lesson') }}</a></div>
    <div class="split">
        <section class="box lms"><h2>{{ __('List of lessons') }}</h2>
            @if ($chapters->isEmpty())<p>{{ __('No lessons yet.') }}</p>@else<p>{{ __('Press the arrows to change the order. It changes on the trainees\' screens at once.') }}</p>@endif
            @foreach ($chapters as $c)
                <details class="chap">
                    <summary><b>{{ Local::digits($loop->iteration) }}. {{ $c->t('title') }}</b> <small>{{ __('Change name') }}</small></summary>
                    <form class="line-form" method="post" action="{{ route('staff.lms.chapter', $c) }}">@csrf @method('PUT')
                        <label>{{ __('Name') }}<input name="title" value="{{ $c->title }}" maxlength="200"></label><label>{{ __('Name (English)') }}<input name="title_en" value="{{ $c->title_en }}" maxlength="200"></label><button class="btn small">{{ __('Save') }}</button></form>
                    @unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['chapter', $c->id]) }}">@csrf<button class="link">{{ __('Move the whole chapter up') }}</button></form>@endunless
                </details>
                <ul class="records">
                    @foreach ($c->lessons as $l)
                        <li>
                            <x-icon :name="$l->icon()"/>
                            <div class="grow"><a href="{{ route('staff.lms.lesson', [$subject, $l]) }}">{{ $l->t('title') }}</a><small>{{ $l->about() }}@if ($l->opens_on?->isFuture()){{ __(', opens :openson', ['openson' => Local::date($l->opens_on)]) }}@endif</small>@unless ($l->is_published)<em>{{ __('Hidden') }}</em>@endunless</div>
                            @unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['lesson', $l->id]) }}">@csrf<button class="btn line small" aria-label="{{ __('Move up: :title', ['title' => $l->t('title')]) }}">↑</button></form>@endunless
                        </li>
                    @endforeach
                </ul>
            @endforeach
        </section>
        <section class="box lms"><h2>{{ __('About the subject') }}</h2>
            <form method="post" action="{{ route('staff.lms.subject', $subject) }}">@csrf @method('PUT')
                @include('staff.lms.subject-form')
                <label class="check"><input type="checkbox" name="is_published" value="1" @checked($subject->is_published)> {{ __('Trainees can see it') }}</label>
                <p class="row"><button class="btn">{{ __('Save') }}</button></p>
            </form>
            <form method="post" action="{{ route('staff.lms.subject', $subject) }}" data-ask="{{ __(':name: delete the subject?', ['name' => $subject->t('name')]) }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the subject') }}</button></form>
        </section>
    </div>
@endsection
