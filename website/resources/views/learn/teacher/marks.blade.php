@extends('learn.layout')
@section('title', __('Marks'))
@section('content')
    <h1>{{ __('Marks') }}</h1>
    <form class="find"><select name="subject" aria-label="{{ __('Subject') }}" required><option value="">{{ __('Subject') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of?->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><select name="batch" aria-label="{{ __('Batch') }}"><option value="">{{ __('Batch') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch?->id === $b->id)>{{ $b->label() }}</option>@endforeach</select><button class="btn line">{{ __('Show') }}</button></form>
    @if (! $rows)<p>{{ __('Choose a subject and a batch.') }}</p>
    @elseif ($rows->isEmpty())<p>{{ __('Nobody is in it yet.') }}</p>
    @else
        <p>{{ __('Marks in grey are counted from the assignments and quizzes. Write in a box to use your own. The office publishes the result.') }}@if ($all->contains(fn ($r) => $r->grade?->isLocked())) {{ __('Published marks are locked. The office can open them.') }}@endif</p>
        <form method="post" action="{{ route('learn.marks.save', [$of->id, $batch->id]) }}">@csrf @method('PUT') @include('learn.parts.grades')<button class="btn blue gap">{{ __('Save') }}</button></form>{{ $rows->links('parts.pages') }}
    @endif
@endsection
