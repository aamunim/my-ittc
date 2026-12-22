@extends('staff.layout')
@section('title', __('Get from Excel'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', $kind) }}">{{ $spec['label'] }}</a></p>
    <h1>{{ __('Get :one from Excel', ['one' => $spec['one']]) }}</h1>
    @if (! $rows)
        <p>{{ trans_choice('One person in each row. A name (Bangla, English or both) is enough; a session column is taken too. Up to :x person at a time.|One person in each row. A name (Bangla, English or both) is enough; a session column is taken too. Up to :x people at a time.', App\Support\Sheet::MOST, ['x' => Local::digits(App\Support\Sheet::MOST)]) }}</p>
        <form method="post" action="{{ route('staff.people.import', $kind) }}" enctype="multipart/form-data">
            @csrf
            <div class="field"><label for="file">{{ __('Excel (.xlsx) or CSV file') }}</label><input id="file" type="file" name="file" accept=".xlsx,.csv,.tsv,.txt"></div>
            <div class="field"><label for="text">{{ __('Or copy the cells from Excel and paste them here') }}</label><textarea id="text" name="text" rows="6">{{ old('text') }}</textarea></div>
            <button class="btn">{{ __('Show the list') }}</button>
        </form>
        <p class="hint">{{ __('Nothing is added yet. You first see the list and check what each column holds.') }}</p>
    @else
        <form method="post" action="{{ route('staff.people.import.add', $kind) }}" data-guard>
            @csrf
            <input type="hidden" name="rows" value="{{ json_encode($rows, JSON_UNESCAPED_UNICODE) }}">
            <p>{{ __('Check what each column holds. Leave what must not be on the site, such as phone numbers, on "Skip".') }}</p>
            <div class="wide" tabindex="0" role="region" aria-label="{{ __('The start of the list') }}">
                <table>
                    <thead><tr>@foreach ($columns as $at => $field)
                        <th><select name="columns[{{ $at }}]" aria-label="{{ __('Column :at', ['at' => Local::digits($at + 1)]) }}">
                            <option value="">{{ __('Skip') }}</option>
                            @foreach ($fields as $key => $label)<option value="{{ $key }}" @selected($field === $key)>{{ $label }}</option>@endforeach
                        </select></th>
                    @endforeach</tr></thead>
                    <tbody>@foreach (array_slice($rows, 0, 8) as $row)<tr>@foreach ($row as $cell)<td>{{ Str::limit($cell, 60) }}</td>@endforeach</tr>@endforeach</tbody>
                </table>
            </div>
            <p class="hint">{{ __(':rows rows in all:rowsb.', ['rows' => Local::digits(count($rows)), 'rowsb' => count($rows) > 8 ? __(', the first 8 are here') : '']) }}</p>
            <label class="check"><input type="checkbox" name="header" value="1" @checked($header)> {{ __('The first row is column names, not a person') }}</label>
            <div class="field"><label for="session">{{ __('Session for those without one (such as 2026)') }}</label><input id="session" name="session" maxlength="40"></div>
            <label class="check"><input type="checkbox" name="is_published" value="1" checked> {{ __('Show on the site at once') }}</label>
            <p class="hint">{{ __('Someone with the same name in the same session is not added again.') }}</p>
            <div class="save"><button class="btn">{{ __('Add') }}</button> <a href="{{ route('staff.people.import', $kind) }}">{{ __('Use another file') }}</a></div>
        </form>
    @endif
@endsection
