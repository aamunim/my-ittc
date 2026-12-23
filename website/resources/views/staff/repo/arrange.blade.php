@extends('staff.layout')
@section('title', __('Change the order'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.repo.subject', $subject) }}">{{ $subject->t('name') }}</a></p>
    <h1>{{ __('Change the order') }}</h1>
    <p>{{ __('Drag a class by its handle. The numbers follow the order when you save.') }}</p>
    <form method="post" action="{{ route('staff.repo.order', $subject) }}" data-guard>@csrf @method('PUT')
        <ol class="sections">@foreach ($lectures as $l)<li>
            <button type="button" class="grip" aria-label="{{ __(':bn: drag to move, or press the up and down arrows', ['bn' => $l->name()]) }}"><svg viewBox="0 0 16 24" aria-hidden="true"><path d="M5 5h.01M11 5h.01M5 12h.01M11 12h.01M5 19h.01M11 19h.01"/></svg></button>
            <b class="grow">{{ $l->name() }}<small>{{ __('Now class :n', ['n' => App\Support\Local::digits($l->position)]) }}</small></b><input type="hidden" name="position[{{ $l->id }}]" value="{{ $loop->iteration }}" data-position>
        </li>@endforeach</ol>
        <div class="save"><button class="btn">{{ __('Save') }}</button><a href="{{ route('staff.repo.subject', $subject) }}">{{ __('Not now') }}</a></div>
    </form>
@endsection
