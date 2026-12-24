{{-- The classes of a subject, and the chosen one with its files: in Staff only and for teachers. $area: the beginning of the routes' names; $can: may files be changed here? --}}
@php $n = App\Support\Local::digits(...); @endphp
<nav aria-label="{{ __('All classes') }}">
    <ol>@foreach ($lectures as $l)<li><a href="{{ route("$area.subject", [$subject, 'class' => $l->id]) }}" @if ($l->is($lecture)) aria-current="true" @endif><i class="cell {{ $l->state() }}">{{ $n($l->position) }}</i><span><b>{{ $l->name() }}</b><small>{{ $l->items->isEmpty() ? __('Nothing yet') : trans_choice(':n file|:n files', $l->items->count(), ['n' => $n($l->items->count())]).($l->state() === 'some' ? ', '.__('no slides') : '') }}</small></span></a></li>@endforeach</ol>
    @if ($area === 'staff.repo')<details class="more" @if ($errors->hasAny('titles', 'count')) open @endif><summary><x-icon name="plus"/>{{ __('Add classes') }}</summary>@include('staff.repo.add')</details>@endif
</nav>
<section>
    <a class="btn line small rback" href="{{ route("$area.subject", $subject) }}"><x-icon name="back"/>{{ __('All classes') }}</a>
    <small>{{ $lecture->number() }}</small><h2>{{ $lecture->name() }}</h2>
    @if ($lecture->about)<p class="pre">{{ $lecture->about }}</p>@endif
    @if ($lecture->items->contains(fn ($i) => $i->version_id))<p><a class="btn line small" href="{{ route("$area.zip", $lecture) }}"><x-icon name="down"/>{{ __('Whole class in a ZIP') }}</a></p>@endif
    <ul class="items">@forelse ($lecture->items as $i)@include('staff.repo.item')@empty<li class="bare">{{ __('No files for this class yet.') }}</li>@endforelse</ul>
    @if ($lecture->tip)<div class="tip"><b>{{ __('For the one who teaches it') }}</b><p class="pre">{{ $lecture->tip }}</p></div>@endif
    @if ($can)
    @include('staff.repo.give')
    <details class="more"><summary><x-icon name="pen"/>{{ __('Title, what is covered, and a tip') }}</summary>
        <form method="post" action="{{ route("$area.class", $lecture) }}">@csrf @method('PUT')
            <div class="field"><label for="title">{{ __('Title of the class') }}</label><input id="title" name="title" value="{{ $lecture->title }}" maxlength="200"></div>
            <div class="field"><label for="about">{{ __('What is covered') }}</label><textarea id="about" name="about" rows="3" maxlength="5000">{{ $lecture->about }}</textarea></div>
            <div class="field"><label for="tip">{{ __('A tip for the one who teaches it') }}</label><textarea id="tip" name="tip" rows="3" maxlength="5000">{{ $lecture->tip }}</textarea></div>
            <button class="btn">{{ __('Save') }}</button></form>
        @if ($area === 'staff.repo')<form class="delete" method="post" action="{{ route("$area.class", $lecture) }}" data-ask="{{ $lecture->items->isEmpty() ? __('Delete this class?') : trans_choice('Delete this class and its :n file? It stays in the trash for 30 days.|Delete this class and its :n files? They stay in the trash for 30 days.', $lecture->items->count(), ['n' => $n($lecture->items->count())]) }}">@csrf @method('DELETE')<button class="link danger">{{ __('Delete the class') }}</button></form>@endif
    </details>
    @endif
</section>
