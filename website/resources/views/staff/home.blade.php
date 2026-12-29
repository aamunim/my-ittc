@extends('staff.layout')
@section('title', __('Home page'))
@section('content')
    <h1>{{ __('Home page') }}</h1>
    <p>{{ __('Drag a section by its handle to move it up or down. The switch shows or hides it, and "Edit" changes its texts and pictures.') }}</p>
    <form method="post" action="{{ route('staff.home') }}" data-guard>
        @csrf @method('PUT')
        <div class="sections fixed"><div>
            <b class="grow">{{ __('The large part at the top') }}<small>{{ __('Title, large picture, admission news. Always first.') }}</small></b>
            <a class="edit" href="{{ route('staff.section', 'hero') }}">{{ __('Edit') }}</a>
        </div><div>
            <b class="grow">{{ __('How the slides look and move') }}<small>{{ __('Design, movement, seconds, arrows and height (Gold design)') }}</small></b>
            <a class="edit" href="{{ route('staff.section', 'slider') }}">{{ __('Edit') }}</a>
        </div></div>
        <div class="bar"><h2>{{ __('Sections') }}</h2><a class="btn line" href="{{ route('staff.records.create', 'block') }}"><x-icon name="plus"/>{{ __('New section') }}</a></div>
        <ol class="sections">
            @foreach ($sections as $key => $s)
                <li>
                    <button type="button" class="grip" aria-label="{{ __(':bn: drag to move, or press the up and down arrows', ['bn' => $s['title']]) }}"><svg viewBox="0 0 16 24" aria-hidden="true"><path d="M5 5h.01M11 5h.01M5 12h.01M11 12h.01M5 19h.01M11 19h.01"/></svg></button>
                    <b class="grow">{{ $s['title'] }}<small>@isset($s['block']){{ __('Own section') }}@if ($s['show'] && ! $s['block']->isLive()), {{ __('not within its dates') }}@endif @else{{ $s['title'] === $s['bn'] ? $s['en'] : $s['bn'] }}@endisset</small></b>
                    <a class="edit" href="{{ isset($s['block']) ? route('staff.records.edit', ['block', $s['block']->id]) : route('staff.section', $key) }}">{{ __('Edit') }}</a>
                    <input type="hidden" name="sections[{{ $key }}][show]" value="0">
                    <label class="switch"><input type="checkbox" role="switch" name="sections[{{ $key }}][show]" value="1" @checked($s['show'])><span class="sr">{{ __('Show :bn', ['bn' => $s['title']]) }}</span></label>
                    <input type="hidden" name="sections[{{ $key }}][position]" value="{{ $loop->iteration }}" data-position>
                </li>
            @endforeach
        </ol>
        <p class="hint">{{ __('"The College in Numbers", "Frequently Asked Questions" and the sections you make yourself are only in the Gold and Black designs. The numbers are always just below the large picture. Reviews, photos and questions appear once at least one is added. In the Blue ticket design the course fees are on the admission ticket.') }}</p>
        <div class="save"><button class="btn">{{ __('Save') }}</button>@include('staff.preview-buttons', ['to' => route('staff.home.preview')])</div>
    </form>
    @include('staff.live', ['to' => route('staff.home.preview')])
@endsection
