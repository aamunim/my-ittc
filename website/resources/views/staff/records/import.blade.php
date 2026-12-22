@extends('staff.layout')
@section('title', 'Excel থেকে আনা')
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', $kind) }}">{{ $spec['label'] }}</a></p>
    <h1>Excel থেকে {{ $spec['one'] }} আনা</h1>
    @if (! $rows)
        <p>প্রতি সারিতে একজন। নাম (বাংলা, ইংরেজি বা দুটোই) থাকলেই চলে, সেশনের কলাম থাকলে সেটাও আসে। একবারে {{ Local::digits(App\Support\Sheet::MOST) }} জন পর্যন্ত।</p>
        <form method="post" action="{{ route('staff.people.import', $kind) }}" enctype="multipart/form-data">
            @csrf
            <div class="field"><label for="file">Excel (.xlsx) বা CSV ফাইল</label><input id="file" type="file" name="file" accept=".xlsx,.csv,.tsv,.txt"></div>
            <div class="field"><label for="text">অথবা Excel থেকে ঘরগুলো কপি করে এখানে বসান</label><textarea id="text" name="text" rows="6">{{ old('text') }}</textarea></div>
            <button class="btn">তালিকা দেখান</button>
        </form>
        <p class="hint">এখনই কিছু যোগ হবে না। আগে তালিকাটা দেখাবে, কোন কলামে কী আছে তা মিলিয়ে নেবেন।</p>
    @else
        <form method="post" action="{{ route('staff.people.import.add', $kind) }}" data-guard>
            @csrf
            <input type="hidden" name="rows" value="{{ json_encode($rows, JSON_UNESCAPED_UNICODE) }}">
            <p>প্রতিটা কলামে কী আছে দেখে নিন। যা সাইটে যাবে না, যেমন ফোন নম্বর, সেটা "বাদ" রাখুন।</p>
            <div class="wide" tabindex="0" role="region" aria-label="তালিকার শুরুটা">
                <table>
                    <thead><tr>@foreach ($columns as $at => $field)
                        <th><select name="columns[{{ $at }}]" aria-label="কলাম {{ Local::digits($at + 1) }}">
                            <option value="">বাদ</option>
                            @foreach ($fields as $key => $label)<option value="{{ $key }}" @selected($field === $key)>{{ $label }}</option>@endforeach
                        </select></th>
                    @endforeach</tr></thead>
                    <tbody>@foreach (array_slice($rows, 0, 8) as $row)<tr>@foreach ($row as $cell)<td>{{ Str::limit($cell, 60) }}</td>@endforeach</tr>@endforeach</tbody>
                </table>
            </div>
            <p class="hint">মোট {{ Local::digits(count($rows)) }}টা সারি{{ count($rows) > 8 ? ', এখানে প্রথম ৮টা' : '' }}।</p>
            <label class="check"><input type="checkbox" name="header" value="1" @checked($header)> প্রথম সারিটা কলামের নাম, মানুষ নয়</label>
            <div class="field"><label for="session">যাঁদের সেশন লেখা নেই তাঁদের সেশন (যেমন ২০২৬)</label><input id="session" name="session" maxlength="40"></div>
            <label class="check"><input type="checkbox" name="is_published" value="1" checked> সাথে সাথে সাইটে দেখান</label>
            <p class="hint">একই সেশনে একই নাম আগে থেকে থাকলে সেটা আবার যোগ হবে না।</p>
            <div class="save"><button class="btn">যোগ করুন</button> <a href="{{ route('staff.people.import', $kind) }}">অন্য ফাইল দিন</a></div>
        </form>
    @endif
@endsection
