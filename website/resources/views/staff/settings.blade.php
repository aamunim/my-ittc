@extends('staff.layout')
@section('title', 'সেটিং')
@section('content')
    <h1>সেটিং</h1>
    <form method="post" action="{{ route('staff.settings') }}" enctype="multipart/form-data" data-guard>
        @csrf @method('PUT')
        @foreach ($groups as $group => $fields)
            <fieldset>
                <legend>{{ $group }}</legend>
                @foreach ($fields as $name => [$label, $type])
                    @include('staff.field', ['name' => $name, 'label' => $label, 'type' => $type, 'value' => $site->get($name)])
                @endforeach
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
@endsection
