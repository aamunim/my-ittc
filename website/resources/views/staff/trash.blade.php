@extends('staff.layout')
@section('title', __('Trash'))
@php use App\Support\{Local, Trash}; @endphp
@section('content')
    <h1>{{ __('Trash') }}</h1>
    <p class="lead">{{ trans_choice('What is deleted stays here for :x day, then is removed for good by itself.|What is deleted stays here for :x days, then is removed for good by itself.', Trash::DAYS, ['x' => Local::digits(Trash::DAYS)]) }}</p>
    @if ($records->isEmpty())
        <p>{{ __('The trash is empty.') }}</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.trash.restore') }}">@csrf</form>
        <form id="wipe" method="post" action="{{ route('staff.trash') }}">@csrf @method('DELETE')</form>
        <label class="check all"><input type="checkbox" data-all autocomplete="off"> {{ __('Select all on this page') }}</label>
        <ul class="records box">
            @foreach ($records as $name => $r)
                @php [$icon, $what, $title] = Trash::describe(explode('-', $name)[0], $r); @endphp
                <li>
                    <input type="checkbox" form="bulk" name="names[]" value="{{ $name }}" aria-label="{{ __('Select :title', ['title' => $title]) }}" autocomplete="off">
                    <span class="mark"><x-icon :name="$icon"/></span>
                    <div class="grow"><b>{{ $title }}</b><small>{{ __(':what, stays :deletedat more days', ['what' => $what, 'deletedat' => Local::digits(Trash::daysLeft($r->deleted_at))]) }}</small></div>
                    <form method="post" action="{{ route('staff.trash.restore') }}">@csrf<input type="hidden" name="names[]" value="{{ $name }}"><button class="btn line small" aria-label="{{ __('Bring back :title', ['title' => $title]) }}">{{ __('Bring back') }}</button></form>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk">{{ __('Bring back') }}</button>
            <button type="button" class="btn small" data-wipe="{{ __('Delete the selected ones for good? They cannot be brought back.') }}">{{ __('Delete for good') }}</button>
        </div>
        {{ $pages->links('parts.pages') }}
    @endif
@endsection
