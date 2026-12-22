@extends('staff.layout')
@section('title', $task->exists ? $task->t('title') : 'নতুন অ্যাসাইনমেন্ট')
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.tasks') }}">অ্যাসাইনমেন্ট</a></p>
    <h1>{{ $task->exists ? $task->t('title') : 'নতুন অ্যাসাইনমেন্ট' }}</h1>
    @if ($task->exists)
        <section class="box lms"><h2>জমা ({{ Local::digits($papers->count()) }})</h2>
            <ul class="records">@forelse ($papers as $p)<li><div class="grow"><b>{{ $p->student->name }}</b><small>{{ collect(['রোল '.Local::digits($p->student->code), $p->sentAt(), $p->late(), $p->number()])->filter()->join(', ') }}</small></div>@foreach ($p->files as $f)<a class="btn line small" href="{{ route('staff.lms.paper.page', [$p, $f->id]) }}" target="_blank">{{ Local::digits($loop->iteration) }}</a>@endforeach @if ($p->score !== null)<b>{{ $p->outOf() }}</b>@endif<span class="tag {{ $p->mark()[1] }}">{{ $p->mark()[0] }}</span></li>@empty<li><div class="grow">এখনো কেউ জমা দেননি।</div></li>@endforelse</ul>
            @if ($missing->isNotEmpty())<details><summary>জমা দেননি {{ Local::digits($missing->count()) }} জন</summary><p>{{ $missing->map(fn ($s) => $s->name.' ('.Local::digits($s->code).')')->join(', ') }}</p></details>@endif</section>
    @endif
    <form method="post" action="{{ route('staff.lms.task', array_filter([$task->id])) }}" enctype="multipart/form-data" data-guard>@csrf<fieldset>@include('learn.parts.task-form')</fieldset><div class="save"><button class="btn">সেভ করুন</button></div></form>
    @if ($task->exists)<form method="post" action="{{ route('staff.lms.task.delete', $task) }}" data-ask="অ্যাসাইনমেন্টটা মুছবেন?">@csrf @method('DELETE')<button class="link">অ্যাসাইনমেন্ট মুছুন</button></form>@endif
@endsection
