@extends('staff.layout')
@section('title', __('LMS: course materials'))
@php use App\Support\Local; $here = fn (array $with = []) => route('staff.lms.materials', array_filter($with + ['subject' => $of, 'q' => $words, 'view' => $view === 'list' ? 'list' : null])); $new = route('staff.lms.material', array_filter(['subject' => $of])); @endphp
@section('content')
    <div class="title"><div><h1>{{ __('Course materials') }}</h1><p>{{ trans_choice(':n material|:n materials', $materials->total(), ['n' => Local::digits($materials->total())]) }}</p></div>@if ($subjects->isNotEmpty())<a class="btn line" href="{{ route('staff.lms.space') }}"><x-icon name="folder"/>{{ __('Space the files take') }}</a><a class="btn" href="{{ $new }}" data-pane><x-icon name="plus"/>{{ __('New material') }}</a>@endif</div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <div class="tools">
            <form class="find" role="search">@if ($of)<input type="hidden" name="subject" value="{{ $of }}">@endif @if ($view === 'list')<input type="hidden" name="view" value="list">@endif<input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the materials') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
            <nav class="seg" aria-label="{{ __('How they are shown') }}"><a href="{{ $here(['view' => 'grid']) }}" @if ($view === 'grid') aria-current="true" @endif><x-icon name="layout"/>{{ __('Grid') }}</a><a href="{{ $here(['view' => 'list']) }}" @if ($view === 'list') aria-current="true" @endif><x-icon name="menu"/>{{ __('List') }}</a></nav>
        </div>
        <nav class="chips" aria-label="{{ __('Subject') }}"><a href="{{ route('staff.lms.materials', array_filter(['q' => $words, 'view' => $view === 'list' ? 'list' : null])) }}" @unless ($of) aria-current="true" @endunless>{{ __('All subjects') }}</a>@foreach ($subjects as $s)<a href="{{ $here(['subject' => $s->id]) }}" @if ($of === $s->id) aria-current="true" @endif>{{ $s->t('name') }}</a>@endforeach</nav>
        <a class="dropzone" href="{{ $new }}" data-pane data-drop><x-icon name="up"/>{{ __('Drop files here, many at once, or press to choose') }}</a>
        @if ($materials->isEmpty())<p>{{ __('Nothing found.') }}</p>@elseif ($view === 'list')
            <div class="box over"><table class="tbl">
                <thead><tr><th><input type="checkbox" data-all aria-label="{{ __('Choose all') }}"></th><th>{{ __('Name') }}</th><th>{{ __('Subject') }}</th><th>{{ __('Size') }}</th><th class="n">{{ __('Opened by') }}</th></tr></thead>
                <tbody>@foreach ($materials as $m)<tr><td><input type="checkbox" form="bulk" name="ids[]" value="{{ $m->id }}" aria-label="{{ __('Choose :name', ['name' => $m->t('title')]) }}"></td><td><a id="m{{ $m->id }}" data-fresh data-pane href="{{ route('staff.lms.material.show', $m) }}">@include('staff.lms.kind', ['kind' => $m->kind])<b>{{ $m->t('title') }}</b>@include('staff.lms.material-tags')</a></td><td data-l="{{ __('Subject') }}">{{ $m->subject->t('name') }}@if ($m->lesson)<small>{{ $m->lesson->t('title') }}</small>@endif</td><td data-l="{{ __('Size') }}">{{ $m->about() }}</td><td class="n" data-l="{{ __('Opened by') }}">{{ Local::digits($m->opened) }}</td></tr>@endforeach</tbody>
            </table></div>
        @else
            <ul class="mgrid">@foreach ($materials as $m)
                <li class="box"><a id="m{{ $m->id }}" data-fresh data-pane href="{{ route('staff.lms.material.show', $m) }}"><span class="peek">@if ($m->kind === 'picture' && $m->file)<img src="{{ route('staff.lms.file', $m->file) }}" alt="" loading="lazy">@else<span class="leaf k-{{ $m->kind }}">@if (in_array($m->kind, ['audio', 'link']))<x-icon :name="$m->kind === 'audio' ? 'mic' : 'link'"/>@else<i></i><i></i><i></i><i></i><i></i>@endif</span>@endif</span><span class="in"><b>{{ $m->t('title') }}</b><span>@include('staff.lms.kind', ['kind' => $m->kind])<small>{{ $m->about() }}</small></span>@include('staff.lms.material-tags')</span></a><input type="checkbox" form="bulk" name="ids[]" value="{{ $m->id }}" aria-label="{{ __('Choose :name', ['name' => $m->t('title')]) }}"></li>
            @endforeach</ul>
        @endif
        {{ $materials->links('parts.pages') }}
        <form id="bulk" class="bulk" method="post" action="{{ route('staff.lms.materials.bulk') }}" hidden>@csrf<b></b>
            <select name="to" aria-label="{{ __('Move to a subject') }}"><option value="">{{ __('Move to a subject') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}">{{ $s->t('name') }}</option>@endforeach</select><button class="btn" name="do" value="move">{{ __('Move') }}</button><button class="btn" name="do" value="show">{{ __('Show') }}</button><button class="btn" name="do" value="hide">{{ __('Hide') }}</button><button class="btn" name="do" value="delete" data-confirm="{{ __('Delete the chosen materials? Their files go too.') }}">{{ __('Delete') }}</button></form>
    @endif
@endsection
