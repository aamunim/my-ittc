@extends('staff.layout')
@section('title', $task->exists ? $task->t('title') : __('New assignment'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.tasks') }}">{{ __('Assignments') }}</a></p>
    <h1>{{ $task->exists ? $task->t('title') : __('New assignment') }}</h1>
    @if ($task->exists)
        <section class="box lms"><h2>{{ __('Handed in (:papers)', ['papers' => Local::digits($papers->count())]) }}</h2>
            <ul class="records">@forelse ($papers as $p)<li><div class="grow"><b>{{ $p->student->name }}</b><small>{{ collect([__('Roll :code', ['code' => Local::digits($p->student->code)]), $p->sentAt(), $p->late(), $p->number()])->filter()->join(', ') }}</small></div>@foreach ($p->files as $f)<a class="btn line small" href="{{ route('staff.lms.paper.page', [$p, $f->id]) }}" target="_blank">{{ Local::digits($loop->iteration) }}</a>@endforeach @if ($p->score !== null)<b>{{ $p->outOf() }}</b>@endif<span class="tag {{ $p->mark()[1] }}">{{ $p->mark()[0] }}</span></li>@empty<li><div class="grow">{{ __('Nobody has handed it in yet.') }}</div></li>@endforelse</ul>
            @if ($missing->isNotEmpty())<details><summary>{{ __('Not handed in: :missing', ['missing' => Local::digits($missing->count())]) }}</summary><p>{{ $missing->map(fn ($s) => $s->name.' ('.Local::digits($s->code).')')->join(', ') }}</p></details>@endif</section>
    @endif
    <form method="post" action="{{ route('staff.lms.task', array_filter([$task->id])) }}" enctype="multipart/form-data" data-guard>@csrf<fieldset>@include('learn.parts.task-form')</fieldset><div class="save"><button class="btn">{{ __('Save') }}</button></div></form>
    @if ($task->exists)<form method="post" action="{{ route('staff.lms.task.delete', $task) }}" data-ask="{{ __('Delete the assignment?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the assignment') }}</button></form>@endif
@endsection
