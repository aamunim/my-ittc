@extends('learn.layout')
@section('title', $paper->student->name)
@section('content')
    @include('learn.parts.back', ['to' => route('learn.task', $paper->task_id), 'label' => $paper->task->t('title')])
    <h1>{{ $paper->student->name }}</h1>
    <p class="sub">{{ collect([App\Support\Local::digits($paper->student->code), $paper->sentAt(), $paper->late()])->filter()->join(', ') }}</p>
    @include('learn.parts.paper', ['page' => fn ($f) => route('learn.paper.page', [$paper->id, $f->id])])
@endsection
